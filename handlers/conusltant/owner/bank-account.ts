import "server-only";
// lib
import { userServer } from "@/lib/auth/server";
import prisma from "@/lib/database/db";

// prisma data
import { getStoredBank, saveConsultantBank } from "@/data/consultant-bank";

// utils
import { readBankRequest, type BankInput } from "@/utils/bank-account";

// save or update the current consultant's bank account
export const saveBankAccount = async (data: BankInput) => {
  // user is always derived from the session, never from client input
  // (userServer: a deleted account or a login the password change ended is refused)
  const userId = (await userServer())?.id;
  if (!userId) return { state: false, message: "يرجى تسجيل الدخول" };

  try {
    // consultant must exist before a bank account can be attached
    const consultant = await prisma.consultant.findUnique({
      where: { userId },
      select: { cid: true },
    });
    if (!consultant) return { state: false, message: "يرجى إنشاء الإعلان أولاً" };

    // validate + normalize + derive bank server-side; client never sends bankCode
    const stored = await getStoredBank(consultant.cid);
    const bank = readBankRequest(data, { stored, required: !stored });
    if (!bank.ok) return { state: false, message: bank.message };

    if (bank.kind !== "unchanged")
      await prisma.$transaction((tx) => saveConsultantBank(tx, consultant.cid, bank));

    return { state: true, message: "تم حفظ بيانات الحساب البنكي بنجاح" };
  } catch {
    return { state: false, message: "حدث خطأ ما برجاء المحاولة مرة اخري" };
  }
};
