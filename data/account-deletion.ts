import "server-only";

// packages
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { PaymentState, RefundRequestState, UserRole } from "@/lib/generated/prisma/enums";
import type { DbTx } from "@/lib/database/tx";

// prisma data
import { deleteLoginReferences, isHeldUser, moveUserReferences } from "@/data/user-references";

// lib
import { rateLimit } from "@/lib/rate-limit";
import { notificationSecurityOtp } from "@/lib/notifications/site";

// utils
import { createDeletedId } from "@/utils/actor-id";

// constants
import {
  DELETION_BLOCKERS,
  DELETION_CODE_LENGTH,
  DELETION_CODE_MAX_TRIES,
  DELETION_CODE_SENDS,
  DELETION_CODE_TTL_SECONDS,
  DELETION_CODE_WINDOW,
  type DeletionBlockerCode,
} from "@/constants/account";

export type DeletionBlocker = { code: DeletionBlockerCode; message: string };

// why an account can't be deleted here at all: a consultant (support settles the dues first), or a
// center, collaborator, staff, missing or already deleted account
export type DeletionRefusal = "consultant" | "support";

export type AccountDeletion =
  | { state: "deleted"; deletedId: string }
  | { state: "refused"; refusal: DeletionRefusal }
  | { state: "blocked"; blockers: DeletionBlocker[] };

// the deletion code's row in better auth's verification table (MobileVerification)
const codeIdentifier = (userId: string) => `account-delete:${userId}`;
const hashCode = (userId: string, code: string) =>
  createHash("sha256").update(`${userId}:${code}`).digest("hex");

/**
 * only a client (role USER with no consultant, center, collaboration or shift row) can be deleted
 * @returns why not, or null for a client
 */
export async function deletionRefusal(
  userId: string,
  db: DbTx = prisma,
): Promise<DeletionRefusal | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, deletedAt: true, _count: { select: { Consultant: true } } },
  });
  if (!user || user.deletedAt) return "support";
  if (user.role === UserRole.OWNER || user._count.Consultant > 0) return "consultant";
  if (user.role !== UserRole.USER || (await isHeldUser(db, userId))) return "support";
  return null;
}

/**
 * what stops the deletion now: a PAID order with a meeting that hasn't ended, or with sessions not
 * booked yet (a package), a wallet balance, and a refund request not paid out yet (waiting for its
 * review, or approved). checked on check, code and delete (again inside its transaction)
 */
export async function deletionBlockers(
  userId: string,
  db: DbTx = prisma,
): Promise<DeletionBlocker[]> {
  const [sessions] = await db.$queryRaw<{ upcoming: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM orders o
        JOIN payments p ON p."orderId" = o.oid
        WHERE o.author = ${userId}
          AND p.payment = ${PaymentState.PAID}::"PaymentState"
          AND (
            -- a meeting not done whose end (riyadh date + time + duration) is still ahead
            EXISTS (
              SELECT 1 FROM meetings m
              WHERE m."orderId" = o.oid
                AND m.done = false
                AND m.date ~ '^\\d{4}-\\d{2}-\\d{2}$'
                AND m.time ~ '^\\d{2}:\\d{2}$'
                AND ((m.date || ' ' || m.time)::timestamp AT TIME ZONE 'Asia/Riyadh')
                    + make_interval(mins => COALESCE(NULLIF(regexp_replace(m.duration, '\\D', '', 'g'), '')::int, 60))
                    > now()
            )
            -- sessions of a package (or a program) still to be booked
            OR o."sessionCount" > (SELECT count(*) FROM meetings m WHERE m."orderId" = o.oid)
          )
      ) AS upcoming
    `;
  const wallet = await db.wallet.findUnique({ where: { userId }, select: { credit: true } });
  const pendingRefund = await db.refundRequest.findFirst({
    where: {
      state: { in: [RefundRequestState.PENDING, RefundRequestState.APPROVED] },
      order: { author: userId },
    },
    select: { id: true },
  });

  const blockers: DeletionBlocker[] = [];
  if (sessions?.upcoming) {
    blockers.push({ code: "upcoming_sessions", message: DELETION_BLOCKERS.upcoming_sessions });
  }
  if ((wallet?.credit ?? 0) > 0) {
    blockers.push({ code: "wallet_balance", message: DELETION_BLOCKERS.wallet_balance });
  }
  if (pendingRefund) {
    blockers.push({ code: "pending_refund", message: DELETION_BLOCKERS.pending_refund });
  }
  return blockers;
}

/**
 * a new deletion code to the account's own phone (the sign-in codes' whatsapp template), stored
 * hashed in better auth's verification table; earlier codes stop working
 * @returns the masked phone, or "rate_limited" (more than 3 sends in 10 minutes) / "no_phone"
 */
export async function sendDeletionCode(
  userId: string,
): Promise<{ sentTo: string } | "rate_limited" | "no_phone"> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true, name: true },
  });
  if (!user?.phone) return "no_phone";

  if (
    !(await rateLimit(`account-delete:${userId}`, {
      limit: DELETION_CODE_SENDS,
      window: DELETION_CODE_WINDOW,
    }))
  ) {
    return "rate_limited";
  }

  const code = String(randomInt(0, 10 ** DELETION_CODE_LENGTH)).padStart(DELETION_CODE_LENGTH, "0");
  const identifier = codeIdentifier(userId);
  await prisma.$transaction([
    prisma.mobileVerification.deleteMany({ where: { identifier } }),
    prisma.mobileVerification.create({
      data: {
        identifier,
        // the hash and the wrong tries so far
        value: `${hashCode(userId, code)}:0`,
        expiresAt: new Date(Date.now() + DELETION_CODE_TTL_SECONDS * 1000),
      },
    }),
  ]);

  await notificationSecurityOtp(user.phone, user.name ?? "", code);
  return { sentTo: `•••• ${user.phone.slice(-4)}` };
}

/**
 * is this the account's current deletion code? a wrong code counts a try; after
 * DELETION_CODE_MAX_TRIES (or once expired) the code is gone. consume: a right code is used up
 * (the deletion); without it the code stays for the deletion step (the website's check)
 */
async function matchDeletionCode(userId: string, code: string, consume: boolean): Promise<boolean> {
  const identifier = codeIdentifier(userId);
  const row = await prisma.mobileVerification.findFirst({
    where: { identifier },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return false;

  if (row.expiresAt <= new Date()) {
    await prisma.mobileVerification.deleteMany({ where: { identifier } });
    return false;
  }

  const [stored, triesText] = row.value.split(":");
  const given = Buffer.from(hashCode(userId, code));
  const match =
    !!stored && stored.length === given.length && timingSafeEqual(Buffer.from(stored), given);

  if (match) {
    if (consume) await prisma.mobileVerification.deleteMany({ where: { identifier } });
    return true;
  }

  const tries = Number(triesText ?? 0) + 1;
  if (tries >= DELETION_CODE_MAX_TRIES) {
    await prisma.mobileVerification.deleteMany({ where: { identifier } });
  } else {
    await prisma.mobileVerification.update({
      where: { id: row.id },
      data: { value: `${stored}:${tries}` },
    });
  }
  return false;
}

// the deletion step: a right code is used up
export const consumeDeletionCode = (userId: string, code: string) =>
  matchDeletionCode(userId, code, true);

// the website's check step (signed out): a right code proves the phone and stays for the deletion
export const verifyDeletionCode = (userId: string, code: string) =>
  matchDeletionCode(userId, code, false);

// a live (not deleted) account by its phone, for the website's signed-out flow
export async function liveUserIdByPhone(phone: string): Promise<string | null> {
  // the website sends digits only; an account may hold the same number with a leading +
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const user = await prisma.user.findFirst({
    where: { phone: { in: [digits, `+${digits}`] }, deletedAt: null },
    select: { id: true },
  });
  return user?.id ?? null;
}

/**
 * the one account deletion (the app, the website, and an admin later), in one transaction, all or
 * nothing:
 * - refuses a consultant, a center, a collaborator or staff, and a client with blockers
 * - every record of the account moves to one new "del_" id, as it is: names, phones, reviews, chats,
 *   favorites and notifications stay (data/user-references.ts lists them all)
 * - the login is deleted: accounts, sessions, push and voip tokens, notification settings, pending
 *   codes, then the users row itself. the phone can sign up again, as a new and unrelated account
 * @param by who asked for it, for the log
 */
export async function deleteUserAccount(
  userId: string,
  by: "user" | "admin",
): Promise<AccountDeletion> {
  const result = await prisma.$transaction(
    async (tx): Promise<AccountDeletion> => {
      // the row is locked first: a wallet credit or a second deletion at the same moment waits
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;

      const refusal = await deletionRefusal(userId, tx);
      if (refusal) return { state: "refused", refusal };

      const blockers = await deletionBlockers(userId, tx);
      if (blockers.length > 0) return { state: "blocked", blockers };

      const { phone } = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { phone: true },
      });

      const deletedId = createDeletedId();
      await moveUserReferences(tx, userId, deletedId);
      await deleteLoginReferences(tx, userId);
      await tx.mobileVerification.deleteMany({
        where: { identifier: { in: [codeIdentifier(userId), ...(phone ? [phone] : [])] } },
      });
      if (phone) await tx.verificationToken.deleteMany({ where: { phone } });
      await tx.user.delete({ where: { id: userId } });

      return { state: "deleted", deletedId };
    },
    // about 45 statements over the network: more room than prisma's 5 second default
    { maxWait: 10_000, timeout: 30_000 },
  );

  // no log table fits (finance_logs and meeting_logs belong to an order): the server log, ids only
  if (result.state === "deleted") {
    console.log(
      `[account-delete] ${JSON.stringify({ at: new Date().toISOString(), userId, deletedId: result.deletedId, by })}`,
    );
  }
  return result;
}
