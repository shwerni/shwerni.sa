import "server-only";

// prisma db
import prisma from "@/lib/database/db";
import type { DbTx } from "@/lib/database/tx";

// utils
import { normalizeIban } from "@/lib/api/gatewaies/iban";
import type { BankRequest, StoredBank } from "@/utils/bank-account";

// a request that passed readBankRequest, with something to write
export type CheckedBank = Extract<BankRequest, { kind: "form" | "legacy" }>;

/**
 * the stored account a save is compared with, null before there is one. a failed read throws: it
 * must not pass for "no account"
 * @param consultantId the consultant's cid
 */
export const getStoredBank = (consultantId: number): Promise<StoredBank | null> =>
  prisma.bankAccount.findUnique({
    where: { consultantId },
    select: {
      iban: true,
      holderName: true,
      holderNameEn: true,
      isInternational: true,
      country: true,
      bankName: true,
      swiftCode: true,
    },
  });

/**
 * create or update a consultant's bank account. an old request (no english name sent) keeps the
 * stored english name only while the account stays the same: a name never outlives its account.
 * every column that changes is named here, so a later column is never wiped by a save
 * @param tx the caller's transaction
 * @param consultantId the consultant's cid
 * @param bank the checked request
 */
export async function saveConsultantBank(tx: DbTx, consultantId: number, bank: CheckedBank) {
  let holderNameEn: string | null | undefined;

  if (bank.kind === "form") {
    holderNameEn = bank.data.holderNameEn;
  } else {
    const stored = await tx.bankAccount.findUnique({
      where: { consultantId },
      select: { iban: true, isInternational: true },
    });
    const sameAccount =
      !!stored && !stored.isInternational && normalizeIban(stored.iban) === bank.data.iban;
    // undefined leaves the column as it is
    holderNameEn = sameAccount ? undefined : null;
  }

  const data = { ...bank.data, holderNameEn };
  await tx.bankAccount.upsert({
    where: { consultantId },
    create: { consultantId, ...data },
    update: data,
  });
}
