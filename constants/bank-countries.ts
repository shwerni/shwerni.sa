// constant locale
import ar from "react-phone-number-input/locale/ar.json";
import countries from "@/constants/phone/countries-phone.json";

// the countries of a bank outside saudi arabia, by iso code (the stored value), with the phone
// menu's arabic names
const NAMES: Record<string, string> = { ...ar, ...countries };

// not offered: saudi arabia itself, the one the phone menu leaves out, and codes that aren't a
// country with banks (uninhabited, reserved or test codes)
const EXCLUDED = new Set([
  "SA", "IL", "AC", "AQ", "BV", "GS", "HM", "PN", "TA", "TF", "UM", "XA", "XO", "ZZ",
]);

// first in the list, in this order; the others follow by name
const TOP = ["EG", "KW", "PS", "QA", "OM", "AE", "JO", "LB", "IQ", "BH", "SY", "YE"];

const named = (code: string) => ({ code, name: NAMES[code].trim() });

export const BANK_COUNTRIES: { code: string; name: string }[] = [
  ...TOP.map(named),
  ...Object.keys(NAMES)
    .filter((code) => /^[A-Z]{2}$/.test(code) && !EXCLUDED.has(code) && !TOP.includes(code))
    .map(named)
    .sort((a, b) => a.name.localeCompare(b.name, "ar")),
];

const CODES = new Set(BANK_COUNTRIES.map((country) => country.code));

export const isBankCountry = (code: string) => CODES.has(code);
