// packages
import z from "zod";

// utils
import {
  checkBankSave,
  type BankContext,
  type BankFormValues,
} from "@/utils/bank-account";

// the bank form's fields; the rules are checkBankSave's (they depend on the stored account)
export const bankFormShape = {
  holderName: z.string(),
  holderNameEn: z.string(),
  iban: z.string(),
  isInternational: z.boolean(),
  country: z.string(),
  bankName: z.string(),
  swiftCode: z.string(),
};

// the bank form's errors, one per field
export const refineBankForm = (
  values: BankFormValues,
  ctx: z.RefinementCtx,
  bank: BankContext,
) => {
  const checked = checkBankSave(values, bank);
  if (checked.ok) return;
  for (const [field, message] of Object.entries(checked.errors)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
  }
};

// the bank form on its own
export const createBankFormSchema = (bank: BankContext) =>
  z.object(bankFormShape).superRefine((values, ctx) => refineBankForm(values, ctx, bank));

// the app's bank part: holderName + iban today, and the form's other fields once it sends them.
// the types only: the save handler checks the rules against the stored account (readBankRequest)
export const BankRequestSchema = z.object(bankFormShape).partial().required({ iban: true });
