// packages
import { z } from "zod";

// utils
import { HttpError } from "@/lib/api/http-error";
import { createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import prisma from "@/lib/database/db";
import { cooldownDays, cooldownMessage, cooldownThreshold } from "@/utils/user";
import { toAccountPhone } from "@/utils/phone";

// stored as sign-in looks it up: a saudi mobile (05…, 5…, 9665…, +9665…) as 9665XXXXXXXX; another
// country's number kept as sent, digits only (as the app sends it). it was stored as 05XXXXXXXX,
// which sign-in never matched (scripts/fix-phone-format.ts fixes those rows)
const schema = z.object({
  phone: z
    .string()
    .transform((raw, ctx) => {
      const phone = toAccountPhone(raw);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "invalid phone" });
        return z.NEVER;
      }
      return phone;
    }),
});

// update phone, allowed once every 10 days
export const POST = createPostRoute(async (request) => {
  const { id } = await requireMobileUser(request);
  // never write without a session user id, prisma drops undefined filters
  if (!id) throw new HttpError("غير مصرح", 401);

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) throw new HttpError("رقم الجوال غير صالح", 400);
  const { phone } = parsed.data;

  const current = await prisma.user.findUnique({
    where: { id },
    select: { phone: true },
  });
  // the same number, also when the current one is still stored in another format (05…)
  if (current?.phone && (current.phone === phone || toAccountPhone(current.phone) === phone))
    throw new HttpError("الرقم الجديد مطابق للرقم الحالي", 400);

  try {
    // atomic: cooldown check and write happen in a single statement
    const { count } = await prisma.user.updateMany({
      where: {
        id,
        OR: [
          { phoneChangedAt: null },
          { phoneChangedAt: { lte: cooldownThreshold() } },
        ],
      },
      // the new phone isn't verified yet, for the website or the app
      data: { phone, phoneVerified: null, mobilePhoneVerified: false, phoneChangedAt: new Date() },
    });

    if (count === 0) {
      const last = await prisma.user.findUnique({
        where: { id },
        select: { phoneChangedAt: true },
      });
      throw new HttpError(
        cooldownMessage(
          "رقم الجوال",
          cooldownDays(last?.phoneChangedAt ?? null),
        ),
        429,
      );
    }
  } catch (e) {
    // unique constraint on phone
    if ((e as { code?: string }).code === "P2002")
      throw new HttpError("رقم الجوال مستخدم بالفعل", 409);
    throw e;
  }

  return { ok: true };
});
