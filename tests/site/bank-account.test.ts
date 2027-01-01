// the consultant's bank account rules (utils/bank-account.ts), pure. every number here is made up
import { describe, test } from "node:test";
import assert from "node:assert/strict";

// utils
import {
  bankFormDefaults,
  checkAccountNumber,
  checkArabicName,
  checkBankForm,
  checkBankSave,
  checkEnglishName,
  checkSwiftCode,
  readBankRequest,
  type BankFormValues,
  type StoredBank,
} from "@/utils/bank-account";

// constants
import { getSaudiBank } from "@/constants/saudi-banks";

// a fake saudi iban of a bank code, with its mod-97 check digits
const fakeIban = (bank: string, account = "000000000000000123") => {
  const digits = `${bank}${account}281000`;
  let mod = 0;
  for (const digit of digits) mod = (mod * 10 + Number(digit)) % 97;
  return `SA${String(98 - mod).padStart(2, "0")}${bank}${account}`;
};
const IBAN = fakeIban("80");

const saudi = (over: Partial<BankFormValues> = {}): BankFormValues => ({
  holderName: "", holderNameEn: "Test Person", iban: IBAN, isInternational: false,
  country: "", bankName: "", swiftCode: "", ...over,
});
const international = (over: Partial<BankFormValues> = {}) =>
  saudi({ iban: "12345", isInternational: true, country: "EG", bankName: "Test Bank", swiftCode: "TESTEGCX", ...over });

const message = (check: { ok: boolean; message?: string }) => (check.ok ? null : check.message);
const errorsOf = (values: BankFormValues) => {
  const checked = checkBankForm(values);
  return checked.ok ? {} : checked.errors;
};
const dataOf = (values: BankFormValues) => {
  const checked = checkBankForm(values);
  assert.ok(checked.ok);
  return checked.data;
};

describe("english name", () => {
  test("accepted: letters, spaces and hyphens, trimmed with single spaces", () => {
    assert.deepEqual(checkEnglishName("  Test   Person "), { ok: true, value: "Test Person" });
    assert.ok(checkEnglishName("Al-Test A Person-Name").ok, "a short word in the middle");
    assert.ok(checkEnglishName(`Ab ${"c".repeat(47)}`).ok, "50 characters");
  });

  test("refused, each with its own message", () => {
    assert.equal(message(checkEnglishName("  ")), "الاسم بالإنجليزية مطلوب");
    for (const name of ["اسم تجربة", "Test شخص", "Test Person 2", "Test. Person"])
      assert.equal(message(checkEnglishName(name)), "اكتب الاسم بحروف إنجليزية فقط");
    for (const name of ["Test", "Test -", "Test-Person"])
      assert.equal(message(checkEnglishName(name)), "اكتب الاسم الأول واسم العائلة");
    for (const name of ["T Person", "Test P", "T- Person"])
      assert.equal(message(checkEnglishName(name)), "الاسم الأول واسم العائلة لا يقل كل منهما عن حرفين");
    assert.equal(message(checkEnglishName(`Ab ${"c".repeat(48)}`)), "الاسم لا يزيد عن 50 حرفاً");
  });
});

describe("arabic name", () => {
  test("optional; letters and spaces, two words or more", () => {
    assert.deepEqual(checkArabicName("  "), { ok: true, value: "" });
    assert.deepEqual(checkArabicName(" اسمٌ   تجـربة "), { ok: true, value: "اسم تجربة" });
    assert.equal(message(checkArabicName("تجربة")), "اكتب الاسم الأول واسم العائلة");
    for (const name of ["Test Person", "اسم تجربة 2", "د. اسم تجربة", "اسم، تجربة"])
      assert.equal(message(checkArabicName(name)), "اكتب الاسم بحروف عربية فقط");
  });
});

describe("saudi account", () => {
  test("spaces, dashes, small letters, arabic digits and the 22 digits alone are normalized", () => {
    const arabicDigits = IBAN.replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));
    const typed = [IBAN, IBAN.toLowerCase(), IBAN.slice(2), IBAN.replace(/(.{4})/g, "$1 "), IBAN.replace(/(.{4})/g, "$1-"), arabicDigits];
    for (const iban of typed) {
      const data = dataOf(saudi({ iban }));
      assert.equal(data.iban, IBAN);
      assert.equal(data.bankCode, "80");
    }
  });

  test("a wrong length, another country or a wrong checksum is refused", () => {
    const format = "رقم الآيبان يجب أن يبدأ بـ SA ويتكون من 24 خانة";
    for (const iban of ["", "SA", IBAN.slice(0, -1), `${IBAN}1`, `GB${IBAN.slice(2)}`])
      assert.equal(errorsOf(saudi({ iban })).iban, format);
    const wrong = IBAN.slice(0, -1) + ((Number(IBAN.at(-1)) + 1) % 10);
    assert.equal(errorsOf(saudi({ iban: wrong })).iban, "رقم الآيبان غير صحيح، يرجى التحقق منه");
  });

  test("an unknown bank with a valid checksum is accepted", () => {
    const { bankCode } = dataOf(saudi({ iban: fakeIban("99") }));
    assert.equal(bankCode, "99");
    assert.equal(getSaudiBank(bankCode).ar, "بنك آخر");
  });

  test("the international fields come back empty, whatever was sent in them", () => {
    assert.deepEqual(dataOf(saudi({ country: "EG", bankName: "x", swiftCode: "bad" })), {
      iban: IBAN, bankCode: "80", holderName: null, holderNameEn: "Test Person",
      isInternational: false, country: null, bankName: null, swiftCode: null,
    });
  });
});

describe("international account", () => {
  test("normalized, without any saudi rule", () => {
    assert.deepEqual(dataOf(international({ iban: "ab12 3456-7", swiftCode: " testegcxabc ", bankName: " Test  Bank " })), {
      iban: "AB1234567", bankCode: "", holderName: null, holderNameEn: "Test Person",
      isInternational: true, country: "EG", bankName: "Test Bank", swiftCode: "TESTEGCXABC",
    });
    assert.ok(checkBankForm(international({ iban: "SA123" })).ok, "no checksum and no country rule");
  });

  test("the number: 5 to 34 letters and digits; the swift code: 8 or 11", () => {
    for (const [length, ok] of [[4, false], [5, true], [34, true], [35, false]] as const)
      assert.equal(checkAccountNumber("1".repeat(length)).ok, ok);
    assert.equal(checkAccountNumber("12345_6").ok, false);
    for (const [length, ok] of [[7, false], [8, true], [9, false], [10, false], [11, true], [12, false]] as const)
      assert.equal(checkSwiftCode("A".repeat(length)).ok, ok);
  });

  test("every field is required, the english name too", () => {
    const errors = errorsOf(international({ holderNameEn: "", iban: "", country: "", bankName: "", swiftCode: "" }));
    assert.deepEqual(Object.keys(errors).sort(), ["bankName", "country", "holderNameEn", "iban", "swiftCode"]);
    assert.ok(errorsOf(international({ country: "SA" })).country, "saudi arabia isn't a choice");
    assert.ok(errorsOf(international({ country: "xx" })).country);
  });
});

const row = (over: Partial<StoredBank> = {}): StoredBank => ({
  iban: IBAN, holderName: null, holderNameEn: null, isInternational: false, country: null, bankName: null, swiftCode: null, ...over,
});
const abroad = { iban: "AB12345", isInternational: true, country: "EG", bankName: "Test Bank", swiftCode: "TESTEGCX" };
// the form opened on a row, with some fields edited, then saved
const save = (stored: StoredBank | null, edit: Partial<BankFormValues> = {}) =>
  checkBankSave({ ...bankFormDefaults(stored), ...edit }, { stored, required: false });
const unchanged = { ok: true, data: null };

// the same on the website, where every save needs the whole section
const siteSave = (stored: StoredBank | null, edit: Partial<BankFormValues> = {}) =>
  checkBankSave({ ...bankFormDefaults(stored), ...edit }, { stored, required: true });

describe("website: every save needs the whole bank section", () => {
  test("nothing changed: refused while the english name or the account isn't valid", () => {
    for (const stored of [row(), row({ holderName: "اسم تجربة" }), row(abroad), row({ holderNameEn: "Test" })]) {
      const checked = siteSave(stored);
      assert.ok(!checked.ok);
      assert.deepEqual(Object.keys(checked.errors), ["holderNameEn"]);
    }
    const badIban = siteSave(row({ iban: "SA0000", holderNameEn: "Test Person" }));
    assert.ok(!badIban.ok && badIban.errors.iban);
    const incomplete = siteSave(row({ ...abroad, swiftCode: null, holderNameEn: "Test Person" }));
    assert.ok(!incomplete.ok && incomplete.errors.swiftCode);
  });

  test("valid details are saved, changed or not", () => {
    for (const stored of [row({ holderNameEn: "Test Person" }), row({ ...abroad, holderNameEn: "Test Person" })]) {
      const checked = siteSave(stored);
      assert.ok(checked.ok && checked.data);
      assert.equal(checked.data.iban, stored.iban);
    }
  });

  test("a stored arabic name never blocks and is kept; a changed one is checked", () => {
    for (const holderName of ["تجربة", "د.", "د. اسم تجربة", "Test", null]) {
      const checked = siteSave(row({ holderName, holderNameEn: "Test Person" }));
      assert.ok(checked.ok && checked.data);
      assert.equal(checked.data.holderName, holderName);
    }
    const stored = row({ holderName: "تجربة", holderNameEn: "Test Person" });
    const edited = siteSave(stored, { holderName: "اسم" });
    assert.ok(!edited.ok && edited.errors.holderName);
    const cleared = siteSave(stored, { holderName: "" });
    assert.ok(cleared.ok && cleared.data?.holderName === null);
  });

  test("no account yet: the iban and the english name are required", () => {
    const checked = siteSave(null);
    assert.ok(!checked.ok && checked.errors.iban && checked.errors.holderNameEn);
    assert.ok(siteSave(null, { iban: IBAN, holderNameEn: "Test Person" }).ok);
  });

  test("the server refuses an unchanged account without the name, an old page and a missing bank", () => {
    const site = { stored: row(), required: true };
    for (const input of [{ ...bankFormDefaults(row()) }, { holderName: "اسم تجربة", iban: IBAN }]) {
      const read = readBankRequest(input, site);
      assert.ok(!read.ok);
      assert.equal(read.field, "holderNameEn");
    }
    assert.equal(readBankRequest(null, site).ok, false);
  });
});

describe("app: only a change is checked", () => {
  test("nothing changed: saved without an english name, whatever is stored", () => {
    for (const stored of [
      null,
      row(),
      row({ holderName: "اسم تجربة" }),
      row({ holderName: "تجربة" }),
      row({ holderName: "د. اسم تجربة" }),
      row({ iban: "SA0000" }),
      row({ iban: "SA0000", holderName: "Test Person" }),
      row(abroad),
      row({ holderNameEn: "Test 1" }),
    ])
      assert.deepEqual(save(stored), unchanged);
    // the same values typed another way
    assert.deepEqual(save(row({ holderName: "اسم تجربة" }), { iban: IBAN.slice(2), holderName: " اسم  تجربة " }), unchanged);
    assert.deepEqual(save(row(abroad), { iban: "ab-12345", swiftCode: "testegcx" }), unchanged);
    // left over from a tick taken back
    assert.deepEqual(save(row(), { country: "EG", bankName: "x" }), unchanged);
  });

  test("any bank change needs the english name", () => {
    const edits: [StoredBank | null, Partial<BankFormValues>][] = [
      [null, { iban: IBAN }],
      [row(), { iban: fakeIban("10") }],
      [row(), { holderName: "اسم تجربة" }],
      [row(), { isInternational: true }],
      [row({ holderNameEn: "Test Person" }), { holderNameEn: "" }],
      [row(abroad), { iban: "AB123456" }],
      [row(abroad), { country: "KW" }],
      [row(abroad), { bankName: "Other Bank" }],
      [row(abroad), { swiftCode: "TESTEGCXABC" }],
    ];
    for (const [stored, edit] of edits) {
      const checked = save(stored, edit);
      assert.ok(!checked.ok && checked.errors.holderNameEn, JSON.stringify(Object.keys(edit)));
    }
    const named = save(row(), { iban: fakeIban("10"), holderNameEn: "Test Person" });
    assert.ok(named.ok && named.data?.bankCode === "10");
  });

  test("the english name alone can be added; the stored arabic name is kept without its rule", () => {
    for (const holderName of ["تجربة", "د. اسم تجربة", "Test"]) {
      const added = save(row({ holderName }), { holderNameEn: "Test Person" });
      assert.ok(added.ok && added.data);
      assert.equal(added.data.holderName, holderName);
      assert.equal(added.data.holderNameEn, "Test Person");
    }
    const edited = save(row({ holderName: "تجربة" }), { holderName: "اسم", holderNameEn: "Test Person" });
    assert.ok(!edited.ok && edited.errors.holderName, "a changed one is checked");
    const wrong = save(row(), { holderNameEn: "Test" });
    assert.ok(!wrong.ok && wrong.errors.holderNameEn);
  });

  test("the suggested english name is saved with the form, or can be cleared", () => {
    const stored = row({ holderName: "Test Person" });
    const saved = save(stored);
    assert.ok(saved.ok && saved.data);
    assert.equal(saved.data.holderNameEn, "Test Person");
    assert.deepEqual(save(stored, { holderNameEn: "" }), unchanged);
  });
});

describe("requests", () => {
  const none = { stored: null, required: false };

  test("the old request keeps its old rules and says no english name was sent", () => {
    const read = readBankRequest({ holderName: "Test", iban: IBAN }, none);
    assert.ok(read.ok && read.kind === "legacy");
    assert.equal("holderNameEn" in read.data, false);
    assert.equal(read.data.isInternational, false);
    assert.equal(readBankRequest({ holderName: "اس", iban: IBAN }, none).ok, false);
    assert.equal(readBankRequest({ iban: IBAN }, none).ok, false);
  });

  test("the new form: a change needs the english name, no change writes nothing", () => {
    for (const extra of [{ isInternational: false }, { holderNameEn: "" }, { isInternational: true }]) {
      const read = readBankRequest({ holderName: "اسم تجربة", iban: IBAN, ...extra }, none);
      assert.ok(!read.ok);
      assert.equal(read.field, "holderNameEn");
    }
    const stored = row({ holderName: "تجربة" });
    const same = readBankRequest({ holderName: "تجربة", holderNameEn: "", iban: IBAN, isInternational: false }, { stored, required: false });
    assert.deepEqual(same, { ok: true, kind: "unchanged" });
  });

  test("an arabic name that wasn't sent stays as stored", () => {
    const read = readBankRequest({ iban: IBAN, holderNameEn: "Test Person" }, { stored: row({ holderName: "تجربة" }), required: false });
    assert.ok(read.ok && read.kind === "form");
    assert.equal(read.data.holderName, "تجربة");
  });

  test("anything else is refused", () => {
    for (const input of [null, undefined, "x", {}, { iban: 5, holderName: {} }, { ...saudi(), isInternational: "yes" }])
      assert.equal(readBankRequest(input, none).ok, false);
  });
});

describe("first values", () => {
  const stored = { iban: IBAN, holderName: null, holderNameEn: null, isInternational: false, country: null, bankName: null, swiftCode: null };

  test("an english holder name is suggested only while there is no english name", () => {
    const suggested = bankFormDefaults({ ...stored, holderName: "Test Person" });
    assert.equal(suggested.holderNameEn, "Test Person");
    assert.equal(suggested.holderName, "");
    assert.equal(bankFormDefaults({ ...stored, holderName: "Test Person", holderNameEn: "Other Name" }).holderNameEn, "Other Name");
    assert.equal(bankFormDefaults({ ...stored, holderName: "اسم تجربة" }).holderNameEn, "");
  });

  test("the saudi number is grouped, an international one is as stored", () => {
    assert.equal(bankFormDefaults(null).iban, "SA");
    assert.match(bankFormDefaults(stored).iban, /^(.{4} ){5}.{4}$/);
    assert.equal(bankFormDefaults({ ...stored, iban: "AB12345", isInternational: true }).iban, "AB12345");
  });
});
