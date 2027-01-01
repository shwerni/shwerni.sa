import "server-only";

// prisma types
import type { DbTx } from "@/lib/database/tx";

// every column that holds a User.id, in one place: the account deletion (data/account-deletion.ts)
// and the unverified sign-ups' purge (data/user.ts) both read these lists. a new column that holds a
// user id must be added here (tests/site/account-deletion.test.ts fails until it is). these are the
// database's names, and they go into the sql as they are: never build one from input

export type UserReference = { table: string; column: string };

const refs = (column: string, ...tables: string[]): UserReference[] =>
  tables.map((table) => ({ table, column }));

// kept when the account is deleted, and moved to its "del_" id
export const KEPT_REFERENCES: UserReference[] = [
  ...refs(
    "author",
    "orders",
    "reviews",
    "pleadings",
    "free_sessions",
    "pre_consultations",
    "bank_transfer_requests",
    "article_comments",
  ),
  ...refs(
    "userId",
    "wallets",
    "favorites",
    "notifications",
    "questions",
    "article_comments",
    "article_likes",
    "user_presence",
    "ai_agent_conversations",
    "ai_agent_consents",
    "ai_agent_booking_drafts",
    "ai_agent_pending_changes",
    "ai_agent_change_logs",
    "ai_agent_usage_logs",
  ),
  ...refs("blockerId", "user_blocks"),
  ...refs("blockedId", "user_blocks"),
  ...refs("calleeId", "call_rings"),
  ...refs("callerId", "call_rings"),
  ...refs("actorId", "finance_logs", "meeting_logs"),
  ...refs("requestedById", "refund_requests", "bank_transfer_requests"),
  ...refs("reviewedById", "refund_requests", "bank_transfer_requests"),
  ...refs("refundedById", "refunds"),
  ...refs("createdById", "finance_entries"),
];

// kept too, but the column is a list of user ids
export const KEPT_LIST_REFERENCES: UserReference[] = refs("users", "coupons", "discounts");

// the login itself: deleted with the account
export const LOGIN_REFERENCES: UserReference[] = [
  ...refs("user_id", "accounts", "mobile_accounts", "mobile_sessions"),
  ...refs("userId", "push-tokens", "voip_push_tokens", "notification_settings"),
];

// an account with one of these can't be deleted here (consultants, centers, collaborators, staff)
export const HOLDING_REFERENCES: UserReference[] = refs(
  "userId",
  "consultants",
  "consultant_timings",
  "consultant_closures",
  "center_members",
  "collaborations",
  "shift_agents",
  "shift_attendances",
);

/**
 * move every kept record of a user to another id. raw updates, not prisma's: an updateMany would
 * bump @updatedAt, which the finance pages and the assistant's 90-day cleanup read
 * @param tx the deletion's transaction
 */
export async function moveUserReferences(tx: DbTx, from: string, to: string): Promise<void> {
  for (const { table, column } of KEPT_REFERENCES) {
    await tx.$executeRawUnsafe(`UPDATE "${table}" SET "${column}" = $1 WHERE "${column}" = $2`, to, from);
  }
  for (const { table, column } of KEPT_LIST_REFERENCES) {
    await tx.$executeRawUnsafe(
      `UPDATE "${table}" SET "${column}" = array_replace("${column}", $2, $1) WHERE $2 = ANY("${column}")`,
      to,
      from,
    );
  }
}

// delete a user's login records and push tokens
export async function deleteLoginReferences(tx: DbTx, userId: string): Promise<void> {
  for (const { table, column } of LOGIN_REFERENCES) {
    await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "${column}" = $1`, userId);
  }
}

const readById = ({ table, column }: UserReference) =>
  `SELECT "${column}" AS id FROM "${table}" WHERE "${column}" = ANY($1::text[])`;

// does this user have a consultant, center, collaboration or shift row?
export async function isHeldUser(db: Pick<DbTx, "$queryRawUnsafe">, userId: string): Promise<boolean> {
  const rows = await db.$queryRawUnsafe<{ id: string }[]>(
    HOLDING_REFERENCES.map(readById).join("\nUNION\n"),
    [userId],
  );
  return rows.length > 0;
}

/**
 * which of these users have any row at all, in any table above
 * @param db the client or a transaction
 */
export async function referencedUsers(
  db: Pick<DbTx, "$queryRawUnsafe">,
  ids: string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const reads = [
    ...[...KEPT_REFERENCES, ...LOGIN_REFERENCES, ...HOLDING_REFERENCES].map(readById),
    ...KEPT_LIST_REFERENCES.map(
      ({ table, column }) =>
        `SELECT item AS id FROM "${table}", unnest("${column}") AS item WHERE item = ANY($1::text[])`,
    ),
  ];
  const rows = await db.$queryRawUnsafe<{ id: string }[]>(reads.join("\nUNION\n"), ids);
  return new Set(rows.map((row) => row.id));
}
