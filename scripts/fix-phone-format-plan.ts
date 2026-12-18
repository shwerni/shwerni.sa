// the plan of scripts/fix-phone-format.ts, without the database (tested in tests/mobile/phone-format.test.ts)

// utils
import { toSaudiMobile } from "@/utils/phone";

// an account's id and its stored phone
export interface PhoneRow {
  id: string;
  phone: string;
}

// one account's phone, from the stored 05… to the sign-in format
export interface PhoneFix {
  id: string;
  from: string;
  to: string;
}

// a fix that can't be applied: the normalized number already belongs to another account
export interface PhoneConflict extends PhoneFix {
  ownerId: string;
}

export interface PhoneFixPlan {
  fixes: PhoneFix[];
  conflicts: PhoneConflict[];
  // starts with 05 but isn't a saudi mobile (a wrong length, letters): left as it is
  skipped: PhoneRow[];
}

// the stored format this fixes: a saudi mobile with its local 0 (what the app's phone change saved)
export const LOCAL_SAUDI_MOBILE = /^05\d{8}$/;

/**
 * which accounts get which number
 * @param rows accounts whose phone starts with "05"
 * @param owners the accounts already holding any of the normalized numbers
 */
export function planPhoneFixes(rows: PhoneRow[], owners: PhoneRow[]): PhoneFixPlan {
  const ownerOf = new Map(owners.map((owner) => [owner.phone, owner.id]));
  const plan: PhoneFixPlan = { fixes: [], conflicts: [], skipped: [] };

  for (const row of rows) {
    const to = LOCAL_SAUDI_MOBILE.test(row.phone) ? toSaudiMobile(row.phone) : null;
    if (!to) {
      plan.skipped.push(row);
      continue;
    }

    const ownerId = ownerOf.get(to);
    if (ownerId && ownerId !== row.id) {
      plan.conflicts.push({ id: row.id, from: row.phone, to, ownerId });
      continue;
    }

    // claimed by this plan from now on (two rows can't take the same number)
    ownerOf.set(to, row.id);
    plan.fixes.push({ id: row.id, from: row.phone, to });
  }

  return plan;
}

/**
 * the numbers the plan would write, to look up who already holds them
 * @param rows accounts whose phone starts with "05"
 */
export const targetPhones = (rows: PhoneRow[]) =>
  rows
    .map((row) => (LOCAL_SAUDI_MOBILE.test(row.phone) ? toSaudiMobile(row.phone) : null))
    .filter((phone): phone is string => !!phone);
