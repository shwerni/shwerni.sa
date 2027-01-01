// the consultant's bank account rules: pure, shared by the form (live) and the server (the real
// check). the iban maths stays in lib/api/gatewaies/iban.ts. messages never contain the number

// lib
import { checkSaudiIban, formatIban, normalizeIban } from "@/lib/api/gatewaies/iban";

// constants
import { isBankCountry } from "@/constants/bank-countries";

// limits
export const ENGLISH_NAME_MAX = 50;
const HOLDER_NAME_MIN = 3;
const HOLDER_NAME_MAX = 100;
const BANK_NAME_MIN = 2;
const BANK_NAME_MAX = 100;

// a bank outside saudi arabia has no sama code: the (not null) bankCode column holds this
export const INTERNATIONAL_BANK_CODE = "";

// messages
const MESSAGES = {
  englishRequired: "الاسم بالإنجليزية مطلوب",
  englishScript: "اكتب الاسم بحروف إنجليزية فقط",
  englishWords: "اكتب الاسم الأول واسم العائلة",
  englishShort: "الاسم الأول واسم العائلة لا يقل كل منهما عن حرفين",
  englishLong: `الاسم لا يزيد عن ${ENGLISH_NAME_MAX} حرفاً`,
  arabicScript: "اكتب الاسم بحروف عربية فقط",
  arabicWords: "اكتب الاسم الأول واسم العائلة",
  holderRequired: "يرجى إدخال اسم صاحب الحساب كما هو مسجل في البنك",
  holderLong: "الاسم طويل جداً",
  ibanFormat: "رقم الآيبان يجب أن يبدأ بـ SA ويتكون من 24 خانة",
  ibanChecksum: "رقم الآيبان غير صحيح، يرجى التحقق منه",
  accountNumber: "الآيبان أو رقم الحساب من 5 إلى 34 خانة، حروف إنجليزية وأرقام فقط",
  country: "اختر دولة البنك",
  bankName: "اكتب اسم البنك",
  bankNameLong: `اسم البنك لا يزيد عن ${BANK_NAME_MAX} حرف`,
  swiftCode: "رمز السويفت 8 أو 11 خانة، حروف إنجليزية وأرقام فقط",
  oldPage: "حدّث الصفحة ثم أضف اسمك بالإنجليزية كما في حسابك البنكي",
  invalid: "بيانات الحساب البنكي غير صحيحة",
} as const;

// the bank form's fields
export interface BankFormValues {
  holderName: string;
  holderNameEn: string;
  iban: string;
  isInternational: boolean;
  country: string;
  bankName: string;
  swiftCode: string;
}

// a request's bank part: the form sends every field, the app (and a page opened before the new
// fields) only holderName + iban
export type BankInput = Pick<BankFormValues, "iban"> & Partial<Omit<BankFormValues, "iban">>;

// the columns of bank_accounts a save writes
export interface BankData {
  iban: string;
  bankCode: string;
  holderName: string | null;
  isInternational: boolean;
  country: string | null;
  bankName: string | null;
  swiftCode: string | null;
}

// a checked form: the english name is always in it
export type BankFormData = BankData & { holderNameEn: string };

export type BankErrors = Partial<Record<keyof BankFormValues, string>>;

type FieldCheck = { ok: true; value: string } | { ok: false; message: string };

const valid = (value: string): FieldCheck => ({ ok: true, value });
const invalid = (message: string): FieldCheck => ({ ok: false, message });

// trimmed, with single spaces
const collapse = (input: string) => input.replace(/\s+/g, " ").trim();

/**
 * full name in english: letters, spaces and hyphens, two words or more, the first and the last
 * with two letters or more
 * @param input the name as typed
 */
export function checkEnglishName(input: string): FieldCheck {
  const name = collapse(input);
  if (!name) return invalid(MESSAGES.englishRequired);
  if (!/^[A-Za-z -]+$/.test(name)) return invalid(MESSAGES.englishScript);

  // a hyphen alone isn't a word
  const letters = name.split(" ").map((word) => word.replace(/-/g, "").length);
  const words = letters.filter((count) => count > 0);
  if (words.length < 2) return invalid(MESSAGES.englishWords);
  if (letters[0] < 2 || letters[letters.length - 1] < 2) return invalid(MESSAGES.englishShort);
  if (name.length > ENGLISH_NAME_MAX) return invalid(MESSAGES.englishLong);
  return valid(name);
}

/**
 * account holder's name in arabic, optional ("" is valid): letters and spaces, two words or more.
 * vowel marks and the tatweel are dropped
 * @param input the name as typed
 */
export function checkArabicName(input: string): FieldCheck {
  const name = collapse(input.replace(/[\u0640\u064B-\u0652\u0670]/g, ""));
  if (!name) return valid("");
  if (!/^[\u0620-\u063F\u0641-\u064A\u066E\u066F\u0671-\u06D3 ]+$/.test(name))
    return invalid(MESSAGES.arabicScript);
  if (!name.includes(" ")) return invalid(MESSAGES.arabicWords);
  if (name.length > HOLDER_NAME_MAX) return invalid(MESSAGES.holderLong);
  return valid(name);
}

// the 22 digits alone are accepted too: "SA" is added
const withSaudiPrefix = (input: string) => {
  const iban = normalizeIban(input);
  return /^\d{22}$/.test(iban) ? `SA${iban}` : iban;
};

/**
 * iban or account number of a bank outside saudi arabia: no checksum and no country rule
 * @param input the number as typed
 */
export function checkAccountNumber(input: string): FieldCheck {
  const number = normalizeIban(input);
  return /^[A-Z0-9]{5,34}$/.test(number) ? valid(number) : invalid(MESSAGES.accountNumber);
}

/**
 * swift / bic code, 8 or 11 characters
 * @param input the code as typed
 */
export function checkSwiftCode(input: string): FieldCheck {
  const code = normalizeIban(input);
  return /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(code) ? valid(code) : invalid(MESSAGES.swiftCode);
}

const checkBankName = (input: string): FieldCheck => {
  const name = collapse(input);
  if (name.length < BANK_NAME_MIN) return invalid(MESSAGES.bankName);
  if (name.length > BANK_NAME_MAX) return invalid(MESSAGES.bankNameLong);
  return valid(name);
};

const checkCountry = (input: string): FieldCheck =>
  isBankCountry(input) ? valid(input) : invalid(MESSAGES.country);

/**
 * the bank form: every field checked, normalized to what is stored. the other mode's fields come
 * back null, whatever was sent in them
 * @param values the form's fields
 * @param keptHolderName the stored arabic name when it wasn't changed: kept without its rule
 */
export function checkBankForm(
  values: BankFormValues,
  keptHolderName?: string | null,
): { ok: true; data: BankFormData } | { ok: false; errors: BankErrors } {
  const errors: BankErrors = {};
  // the field's value, or "" with its error noted
  const take = (field: keyof BankFormValues, check: FieldCheck) => {
    if (check.ok) return check.value;
    errors[field] = check.message;
    return "";
  };

  const holderName =
    keptHolderName !== undefined
      ? keptHolderName
      : take("holderName", checkArabicName(values.holderName)) || null;
  const holderNameEn = take("holderNameEn", checkEnglishName(values.holderNameEn));

  let account: Omit<BankData, "holderName">;
  if (values.isInternational) {
    account = {
      iban: take("iban", checkAccountNumber(values.iban)),
      bankCode: INTERNATIONAL_BANK_CODE,
      isInternational: true,
      country: take("country", checkCountry(values.country)),
      bankName: take("bankName", checkBankName(values.bankName)),
      swiftCode: take("swiftCode", checkSwiftCode(values.swiftCode)),
    };
  } else {
    const iban = checkSaudiIban(withSaudiPrefix(values.iban));
    if (!iban.ok)
      errors.iban = iban.reason === "format" ? MESSAGES.ibanFormat : MESSAGES.ibanChecksum;
    account = {
      iban: iban.ok ? iban.iban : "",
      bankCode: iban.ok ? iban.bankCode : "",
      isInternational: false,
      country: null,
      bankName: null,
      swiftCode: null,
    };
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { ...account, holderName, holderNameEn } };
}

// the stored account, as the rules read it
export type StoredBank = Omit<BankData, "bankCode"> & { holderNameEn: string | null };

// what a save is checked against
export interface BankContext {
  // the stored account, null before there is one
  stored: StoredBank | null;
  // true: the website's forms, every save needs the whole section valid. false: the app, which
  // can't send the new fields yet, so only a change is checked
  required: boolean;
}

// the account alone, normalized to compare it with the stored one
const accountKey = (values: BankFormValues) =>
  JSON.stringify(
    values.isInternational
      ? [
          normalizeIban(values.iban),
          values.country,
          collapse(values.bankName),
          normalizeIban(values.swiftCode),
        ]
      : [withSaudiPrefix(values.iban)],
  );

/**
 * a save of the bank details. required: every rule applies, changed or not. otherwise only when
 * something differs from the stored account (data null: nothing changed, nothing to write). the
 * arabic name is checked only when it was changed, in both
 * @param values the form's fields
 * @param context the stored account, and whether the details are required
 */
export function checkBankSave(
  values: BankFormValues,
  { stored, required }: BankContext,
): { ok: true; data: BankFormData | null } | { ok: false; errors: BankErrors } {
  const first = bankFormDefaults(stored);
  const same = (a: string, b: string | null | undefined) => collapse(a) === collapse(b ?? "");

  // unchanged: as stored, or as the form showed it (an english one moved to the english field)
  const asStored = same(values.holderName, stored?.holderName);
  const sameHolder = asStored || same(values.holderName, first.holderName);
  const sameAccount =
    values.isInternational === first.isInternational && accountKey(values) === accountKey(first);

  const checked = sameHolder
    ? checkBankForm(values, asStored ? (stored?.holderName ?? null) : null)
    : checkBankForm(values);
  if (required || !sameHolder || !sameAccount) return checked;

  if (same(values.holderNameEn, stored?.holderNameEn)) return { ok: true, data: null };
  // the suggested name, left as it was: saved with the form, but it never blocks a save
  if (!checked.ok && same(values.holderNameEn, first.holderNameEn)) return { ok: true, data: null };
  return checked;
}

// any of these in a request makes it a request of the new form
const NEW_FIELDS = ["holderNameEn", "isInternational", "country", "bankName", "swiftCode"] as const;

export type BankRequest =
  // the new form: everything was sent and checked
  | { ok: true; kind: "form"; data: BankFormData }
  // the new form with nothing changed: nothing to write
  | { ok: true; kind: "unchanged" }
  // the old request (holderName + iban, a saudi account): no english name was sent
  | { ok: true; kind: "legacy"; data: BankData }
  | { ok: false; field: keyof BankFormValues; message: string };

/**
 * a request's bank part, checked on the server. an old request keeps its old rules
 * @param input the bank part as received
 * @param context the stored account, and whether the details are required
 */
export function readBankRequest(input: unknown, context: BankContext): BankRequest {
  if (!input || typeof input !== "object")
    return { ok: false, field: "iban", message: MESSAGES.invalid };
  const sent = input as Record<string, unknown>;
  const text = (field: keyof BankFormValues) => {
    const value = sent[field];
    return typeof value === "string" ? value : "";
  };

  if (NEW_FIELDS.some((field) => sent[field] !== undefined)) {
    const international = sent.isInternational ?? false;
    if (typeof international !== "boolean")
      return { ok: false, field: "isInternational", message: MESSAGES.invalid };
    const checked = checkBankSave(
      {
        // not sent: the stored name stays
        holderName:
          sent.holderName === undefined ? (context.stored?.holderName ?? "") : text("holderName"),
        holderNameEn: text("holderNameEn"),
        iban: text("iban"),
        isInternational: international,
        country: text("country"),
        bankName: text("bankName"),
        swiftCode: text("swiftCode"),
      },
      context,
    );
    if (checked.ok)
      return checked.data
        ? { ok: true, kind: "form", data: checked.data }
        : { ok: true, kind: "unchanged" };
    const [field, message] = Object.entries(checked.errors)[0];
    return { ok: false, field: field as keyof BankFormValues, message };
  }

  // a website page opened before the new fields: its save can't bring the english name
  if (context.required)
    return { ok: false, field: "holderNameEn", message: MESSAGES.oldPage };

  const holderName = text("holderName").trim();
  if (holderName.length < HOLDER_NAME_MIN)
    return { ok: false, field: "holderName", message: MESSAGES.holderRequired };
  if (holderName.length > HOLDER_NAME_MAX)
    return { ok: false, field: "holderName", message: MESSAGES.holderLong };
  const iban = checkSaudiIban(text("iban"));
  if (!iban.ok) {
    const message = iban.reason === "format" ? MESSAGES.ibanFormat : MESSAGES.ibanChecksum;
    return { ok: false, field: "iban", message };
  }

  return {
    ok: true,
    kind: "legacy",
    data: {
      iban: iban.iban,
      bankCode: iban.bankCode,
      holderName,
      isInternational: false,
      country: null,
      bankName: null,
      swiftCode: null,
    },
  };
}

/**
 * the form's first values. an account holder's name already written in english moves to the
 * english field (a suggestion while that field is empty, stored only on submit)
 * @param stored the stored account, null before there is one
 */
export function bankFormDefaults(stored: StoredBank | null): BankFormValues {
  const holderName = stored?.holderName ?? "";
  const english = checkEnglishName(holderName);

  return {
    holderName: english.ok ? "" : holderName,
    holderNameEn: stored?.holderNameEn || (english.ok ? english.value : ""),
    iban: !stored ? "SA" : stored.isInternational ? stored.iban : formatIban(stored.iban),
    isInternational: stored?.isInternational ?? false,
    country: stored?.country ?? "",
    bankName: stored?.bankName ?? "",
    swiftCode: stored?.swiftCode ?? "",
  };
}
