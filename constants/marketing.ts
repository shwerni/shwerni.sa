// "consultant of the month": one settings row (category "marketing", subKey "consultantOfMonth"),
// value { "cids": number[] } with up to CONSULTANT_OF_MONTH_MAX consultants (the older
// { "cid": number } still reads as a list of one); a missing row, null, an empty list or an
// invalid value means none
export const MARKETING_SETTINGS_CATEGORY = "marketing";
export const CONSULTANT_OF_MONTH_KEY = "consultantOfMonth";

// at most this many consultants of the month at once (the dashboard's picker keeps to it)
export const CONSULTANT_OF_MONTH_MAX = 5;

// the cached read's tag; the dashboard sends it after changing the setting
export const CONSULTANT_OF_MONTH_TAG = "consultant-of-month";
