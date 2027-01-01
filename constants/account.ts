// the name and phone on accounts deleted before 2027-01 (anonymized then). nothing writes it any more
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

// an account that can't be deleted here: a consultant's, and a center's, collaborator's or staff's
export const DELETION_REFUSALS = {
  consultant: "لإغلاق حساب المستشار يرجى التواصل مع الدعم لتسوية المستحقات",
  support: "لحذف هذا الحساب يرجى التواصل مع الدعم",
} as const;

// the answer to a profile edit of a consultant who asked to close the account (requests from before
// 2027-01; consultants now close through support)
export const CLOSURE_REQUESTED = "تم طلب إغلاق هذا الحساب، لا يمكن تعديل الملف";
