// the ids a record's owner column (orders.author, wallets.userId …) can hold besides a User.id:
// - "del_" + cuid: the account was deleted (data/account-deletion.ts). its records keep this one id,
//   so they stay grouped, and it belongs to nobody: never match it to an account
// - "guest_" + cuid: reserved for signed-out browsers (planned). nothing creates it yet; guest
//   bookings still use "temp"
export const DELETED_ID_PREFIX = "del_";
export const GUEST_ID_PREFIX = "guest_";

export const isDeletedId = (id: string | null | undefined): boolean => !!id?.startsWith(DELETED_ID_PREFIX);

export const isGuestId = (id: string | null | undefined): boolean => !!id?.startsWith(GUEST_ID_PREFIX);

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

// a cuid's shape ("c", the time in base36, then random base36; 25 characters). prisma makes its own
// only as a column default, so the part after a prefix is made here
const cuid = (): string => {
  const time = Date.now().toString(36);
  const random = Array.from(
    globalThis.crypto.getRandomValues(new Uint8Array(24 - time.length)),
    (byte) => BASE36[byte % 36],
  ).join("");
  return `c${time}${random}`;
};

// a new id for a deleted account's records
export const createDeletedId = (): string => `${DELETED_ID_PREFIX}${cuid()}`;
