// account deletion (anonymization): the value that replaces a deleted client's name and phone
export const DELETED_USER_LABEL = "مستخدم محذوف";

// the deletion code: 5 digits, valid 5 minutes, at most 3 sends per 10 minutes, 5 wrong tries
export const DELETION_CODE_LENGTH = 5;
export const DELETION_CODE_TTL_SECONDS = 5 * 60;
export const DELETION_CODE_SENDS = 3;
export const DELETION_CODE_WINDOW = "10 m";
export const DELETION_CODE_MAX_TRIES = 5;

// the blockers' messages (the app's spec, shown as is)
export const DELETION_BLOCKERS = {
  upcoming_sessions:
    "لديك جلسات قادمة مدفوعة. تواصل مع الدعم لإلغائها قبل حذف الحساب.",
  wallet_balance:
    "لديك رصيد في المحفظة. استخدمه في حجز أو تواصل مع الدعم لاسترداده قبل حذف الحساب.",
  pending_refund:
    "لديك طلب استرداد قيد المعالجة. انتظر اكتماله أو تواصل مع الدعم قبل حذف الحساب.",
} as const;

export type DeletionBlockerCode = keyof typeof DELETION_BLOCKERS;

// a consultant's account closure (POST /owner/account/closure): the blockers, in the clients' style;
// the others are the clients' own (the account's own bookings, wallet and refunds)
export const CLOSURE_BLOCKERS = {
  ...DELETION_BLOCKERS,
  upcoming_sessions:
    "لديك جلسات قادمة مدفوعة مع عملائك. أكملها أو تواصل مع الدعم لإلغائها قبل إغلاق الحساب.",
} as const;

export type ClosureBlockerCode = keyof typeof CLOSURE_BLOCKERS;

// the closure's phone code: the clients' deletion code and texts (handlers/clients/account-deletion.ts)
export const DELETION_CODE_INVALID = "رمز التحقق غير صحيح أو منتهي الصلاحية";
export const DELETION_CODE_RATE_LIMITED = "عدد كبير من المحاولات، حاول لاحقاً";
export const DELETION_NO_PHONE = "لا يوجد رقم جوال لهذا الحساب، تواصل مع الدعم";

// the closure's 409 (with the blockers), and the answer to a profile edit once it's asked
export const CLOSURE_BLOCKED = "لا يمكن إغلاق الحساب الآن";
export const CLOSURE_REQUESTED = "تم طلب إغلاق هذا الحساب، لا يمكن تعديل الملف";
