import "server-only";
// prisma db
import prisma from "@/lib/database/db";

// prisma prisma
import { PaymentState, UserRole } from "@/lib/generated/prisma/enums";

// prisma data
import { referencedUsers } from "@/data/user-references";

// get unique user by phone
export const getUserLogin = async (phone: string, administrator: boolean) => {
  try {
    // get public user
    // web login: clients, consultants and center accounts; management login: staff only
    // (a center account never signs in through the management login)
    const user = administrator
      ? await prisma.user.findFirst({
          where: {
            phone,
            role: {
              notIn: [UserRole.USER, UserRole.OWNER, UserRole.CENTER],
            },
          },
        })
      : await prisma.user.findFirst({
          where: {
            phone,
            role: {
              in: [UserRole.USER, UserRole.OWNER, UserRole.CENTER],
            },
          },
        });
    return user;
  } catch {
    return null;
  }
};

// get unique user by phone
export const getUserByPhone = async (phone: string) => {
  try {
    const exist = await prisma.user.findUnique({ where: { phone } });
    return exist;
  } catch {
    return null;
  }
};

// the user fields the website reads by id (session, layouts, settings handlers). an explicit select:
// never the password hash, passwordChangedAt, the other account dates or tokens
const accountSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  phoneVerified: true,
  updated_at: true,
} as const;

// get unique user by Id
export const getUserById = async (id: string) => {
  try {
    const exist = await prisma.user.findUnique({
      where: { id },
      select: accountSelect,
    });
    // if not exist
    if (!exist) return null;
    // return
    return exist;
  } catch {
    return null;
  }
};

/**
 * the account settings page's user: only what its client form shows and sends (it goes to the
 * browser). never the password hash, passwordChangedAt or tokens
 * @param id the session user
 */
export const getProfileUser = async (id: string) => {
  try {
    return await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, phone: true, updated_at: true },
    });
  } catch {
    return null;
  }
};

// get unique user by Id
export const getUsersByRole = async (role: UserRole) => {
  try {
    const exist = await prisma.user.findMany({
      where: { role },
      select: { id: true, name: true, phone: true, role: true },
    });
    // if not exist
    if (!exist) return null;
    return exist;
  } catch {
    return null;
  }
};

// get unique user by email
export const getUserByEmail = async (email: string) => {
  try {
    const exist = await prisma.user.findUnique({
      where: { email },
      select: { email: true },
    });
    return exist;
  } catch {
    return null;
  }
};

// createUser register
export const createUser = async (
  role: UserRole,
  username: string,
  email: string | undefined,
  phone: string,
  password: string,
) => {
  try {
    await prisma.user.create({
      data: { name: username, email, phone, role, password },
    });
    return true;
  } catch {
    return null;
  }
};

type OrderFilter = {
  userId: string;
  type?: "upcoming" | "past" | "all";
  paymentState?: string;
};

export async function getUserOrders({
  userId,
  type,
  paymentState,
}: OrderFilter) {
  const now = new Date();

  return prisma.order.findMany({
    where: {
      author: userId,

      // upcoming / past filter (skip if type is "all" or empty)
      ...(type && type !== "all"
        ? type === "upcoming"
          ? { due_at: { gte: now } }
          : { due_at: { lt: now } }
        : {}),

      // payment state filter (skip if paymentState is "all" or empty)
      ...(paymentState && paymentState !== "all"
        ? { payment: { payment: paymentState as PaymentState } }
        : {}),
    },

    include: {
      consultant: true,
      payment: true,
    },

    orderBy: {
      due_at: "desc",
    },
  });
}

// the purge's limits: at most this many accounts deleted in one run, read a page at a time
const PURGE_LIMIT = 200;
const PURGE_PAGE = 1000;

/**
 * hard-delete the sign-ups that never verified a phone (the cron). only accounts without a single
 * row in any table that holds a user id (data/user-references.ts): one that changed its phone and
 * hasn't verified the new one also has no phoneVerified, and its records must never lose it. at most
 * PURGE_LIMIT in one run, the next run takes the rest
 * @param deadline only accounts created before it
 */
export const removeUnverifiedUsers = async (deadline: Date) => {
  try {
    const where = {
      phoneVerified: null,
      deletedAt: null,
      role: UserRole.USER,
      created_at: { lt: deadline },
    };

    // the accounts that hold nothing, oldest first. those that hold something stay, so the pages
    // move past them
    const empty: string[] = [];
    let after: string | undefined;
    while (empty.length < PURGE_LIMIT) {
      const page = await prisma.user.findMany({
        where,
        select: { id: true },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        take: PURGE_PAGE,
        ...(after && { cursor: { id: after }, skip: 1 }),
      });
      const ids = page.map((user) => user.id);
      const held = await referencedUsers(prisma, ids);
      empty.push(...ids.filter((id) => !held.has(id)));
      if (page.length < PURGE_PAGE) break;
      after = ids.at(-1);
    }
    const chosen = empty.slice(0, PURGE_LIMIT);
    if (chosen.length === 0) return { count: 0 };

    // the rows locked and every condition checked again: one may have verified or booked meanwhile
    const deleted = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ANY(${chosen}::text[]) ORDER BY id FOR UPDATE`;
        const held = await referencedUsers(tx, chosen);
        const rows = await tx.user.findMany({
          where: { ...where, id: { in: chosen.filter((id) => !held.has(id)) } },
          select: { id: true },
        });
        const ids = rows.map((row) => row.id);
        await tx.user.deleteMany({ where: { id: { in: ids } } });
        return ids;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    console.log(`[cron-unverified] deleted ${deleted.length}: ${deleted.join(", ")}`);
    return { count: deleted.length };
  } catch (error) {
    console.error("[cron-unverified] failed", error instanceof Error ? error.message : "unknown error");
    return null;
  }
};
