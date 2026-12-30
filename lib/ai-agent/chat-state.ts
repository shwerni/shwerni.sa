import "server-only";

// shwerni ai agent: what the conversation already settled, kept by code and given to the model each
// turn as a short "known so far" block (prompt.ts), so it never asks again what the client said.
// it's read again every turn from the conversation itself (the saved chat's stored messages, or
// the tab's): the tools' inputs and outputs, the safety cards shown, and a few fixed word lists on
// the client's own words. the model never writes it
// - topic and excluded topics: the latest searchConsultants need, every notNeed
// - the consultant's gender: a search's gender, or the client's answer to the gender question
//   (اي شيء، ما يفرق → any)
// - the client's gender: their own words about themselves (أنا مطلقة، زوجي → female; زوجتي → male),
//   else the latest search's clientGender
// - when: the latest client message that asks for الحين / اليوم / بكرة (or says it's urgent); the
//   day asked for times
// - the chosen consultant: the card's «أبغى أحجز مع …», getConsultant, his times, packages or summary
// - the consultants shown (cids), the safety cards shown (their kinds)
// - no slots today: the latest search's cards all have hasSlotToday false (and every next time is
//   still after today, so an older day's search doesn't count)
// - family law: custody, child support (نفقة), visitation or an ex who doesn't pay for the children

// constants
import { bookMessage } from "@/constants/ai-agent/copy";

// utils
import { timeZone } from "@/utils/date";

// lib
import { foldArabic, nameKey } from "@/lib/ai-agent/arabic";

// types
import type { SafetyKind } from "@/constants/ai-agent/safety";
import type { AgentMode } from "@/lib/ai-agent/schemas";
import type { SafetyLevel } from "@/lib/ai-agent/safety-check";
import type { AgentUIMessage } from "@/types/ai-agent";

export type ChatState = {
  topic: string | null;
  excluded: string[];
  consultantGender: "MALE" | "FEMALE" | "ANY" | null;
  clientGender: "MALE" | "FEMALE" | null;
  when: "now" | "today" | "tomorrow" | null;
  // the latest day asked for times (yyyy-MM-dd)
  day: string | null;
  chosen: { cid: number; name: string } | null;
  shown: number[];
  // none of the latest search's consultants has a free time today
  noSlotsToday: boolean;
  safety: SafetyKind[];
  familyLaw: boolean;
  // a family-law (LAW) search ran, or a reply already offered one
  familyLawOffered: boolean;
};

// ─── word lists (folded: foldArabic) ──────────────────────────────────────────

const folded = (list: string[]) => new Set(list.map(foldArabic));

// "my husband / my ex-husband": a woman talking; "my wife": a man
const FEMALE_OWN = folded(["زوجي", "طليقي", "خطيبي"]);
const MALE_OWN = folded(["زوجتي", "طليقتي", "خطيبتي", "حرمتي", "مرتي"]);
// "أنا …": the word after it
const FEMALE_SELF = folded([
  "مطلقة", "مطلقه", "أرملة", "حامل", "أم", "بنت", "زوجة", "متزوجة", "مخطوبة", "تعبانة", "زعلانة", "حزينة",
  "خايفة", "محتارة", "متضايقة", "مضغوطة", "طالبة", "موظفة",
]);
const MALE_SELF = folded([
  "مطلق", "أرمل", "أب", "رجل", "متزوج", "مخطوب", "تعبان", "زعلان", "حزين", "خايف", "محتار", "متضايق",
  "مضغوط", "طالب", "موظف",
]);
const SELF = folded(["أنا", "اني"]);

// the gender question (the Flow's question 2) and the answers to it
const GENDER_QUESTION = foldArabic("مستشار ولا مستشارة");
const ANY_ANSWERS = [
  "اي شي", "اي شيء", "ايشي", "اي احد", "اي واحد", "اي واحده", "ما يفرق", "مايفرق", "ما تفرق", "ماتفرق",
  "عادي", "كلهم", "سيان", "مو مهم", "مب مهم", "ما يهم", "لا يهم", "ما عندي مانع", "مافي فرق", "ما فيه فرق",
  "اللي تشوفه", "على كيفك", "any", "anyone", "whatever",
].map(foldArabic);
const FEMALE_ANSWER = folded(["مستشارة", "امرأة", "حرمة", "بنت", "أنثى", "نساء"]);
const MALE_ANSWER = folded(["مستشار", "رجال", "رجل", "ذكر"]);

// when. a hurry word always counts; "now / today / tomorrow" only in a short message or one that
// asks for a session or someone ("والأب الان اختلس" is a story, not a time)
const HURRY_WORDS = folded(["حالا", "فورا", "بسرعة", "ضروري", "مستعجل", "مستعجلة", "asap"]);
const HURRY_PHRASES = ["اقرب وقت"].map(foldArabic);
const NOW_WORDS = folded(["الحين", "الآن", "now"]);
const TODAY_WORDS = folded(["اليوم", "الليلة", "today", "tonight"]);
const TOMORROW_WORDS = folded(["بكرة", "بكرا", "غدا", "tomorrow"]);
const ASKS_WORDS = folded([
  "أبغى", "أبغا", "أبي", "ابغي", "احتاج", "أحتاج", "ودي", "جلسة", "موعد", "أحجز", "حجز", "أتكلم", "أكلم", "متوفر",
  "متوفرة", "متاح", "يناسبني", "ممكن", "أحد", "مستشار", "مستشارة", "want", "need", "session",
]);
// a message this short is an answer (الحين، اليوم بالليل)
const SHORT_ANSWER_WORDS = 3;

// family law: custody, child support, visitation, an ex who doesn't pay or cooperate
const FAMILY_LAW_WORDS = folded(["حضانة", "الحضانة", "نفقة", "النفقة", "الرؤية", "النفقه"]);
const FAMILY_LAW_PHRASES = [
  "زيارة العيال", "زيارة الأطفال", "زيارة عيالي", "رؤية العيال", "رؤية الأطفال", "الصرف عليهم", "للصرف عليهم",
  "يصرف عليهم", "ما يصرف", "مايصرف", "لا يصرف", "ما يدفع", "لا يدفع", "ما يتعاون", "لا يتعاون", "وقف المصروف",
].map(foldArabic);
const FAMILY_LAW_OFFER = ["قضايا الأسرة", "قانوني", "محامي"].map(foldArabic);

// ─── helpers ──────────────────────────────────────────────────────────────────

type Part = { type: string; text?: string; input?: unknown; output?: unknown };
type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (message: AgentUIMessage) =>
  (message.parts as Part[]).map((p) => (p.type === "text" ? (p.text ?? "") : "")).join(" ");

const wordsOf = (text: string) => foldArabic(text).split(" ").filter(Boolean);

// a word in the set, with or without one leading و / ف / ب / ل
const inSet = (word: string, set: Set<string>) => set.has(word) || (word.length > 3 && /^[وفبل]/.test(word) && set.has(word.slice(1)));

const hasWord = (words: string[], set: Set<string>) => words.some((w) => inSet(w, set));

// a phrase as whole words (a leading و / ف / ب / ل on its first word allowed)
const LEADS = [" ", " و", " ف", " ب", " ل"];
const hasPhrase = (text: string, phrases: string[]) => {
  const padded = ` ${foldArabic(text)} `;
  return phrases.some((p) => LEADS.some((lead) => padded.includes(`${lead}${p} `)));
};

// "أنا X" with X in the set
const saysSelf = (words: string[], set: Set<string>) =>
  words.some((w, i) => inSet(w, SELF) && i + 1 < words.length && set.has(words[i + 1]));

const cidOf = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null);
const nameOf = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

// the consultant a tool output names ({ consultant: { cid, name } } or a draft's)
function consultantIn(value: unknown): { cid: number; name: string } | null {
  if (!isObj(value)) return null;
  const c = isObj(value.consultant) ? value.consultant : isObj(value.draft) && isObj(value.draft.consultant) ? value.draft.consultant : null;
  if (!c) return null;
  const cid = cidOf(c.cid);
  const name = nameOf(c.name);
  return cid && name ? { cid, name } : null;
}

// ─── the state ────────────────────────────────────────────────────────────────

export const EMPTY_STATE: ChatState = {
  topic: null,
  excluded: [],
  consultantGender: null,
  clientGender: null,
  when: null,
  day: null,
  chosen: null,
  shown: [],
  noSlotsToday: false,
  safety: [],
  familyLaw: false,
  familyLawOffered: false,
};

/**
 * what the conversation settled so far, from code only (see the header)
 * @param messages the checked conversation (sanitizeAgentMessages), oldest first
 * @param today riyadh today (yyyy-MM-dd)
 */
export function conversationState(messages: AgentUIMessage[], today: string = timeZone().date): ChatState {
  const state: ChatState = { ...EMPTY_STATE, excluded: [], shown: [], safety: [] };
  // every consultant a tool named, by cid (a typed «أبغى أحجز مع …» is matched against them)
  const names = new Map<number, string>();
  const ownGender = { female: false, male: false };
  let searchedClientGender: "MALE" | "FEMALE" | null = null;
  let askedGender = false;
  const bookPrefix = foldArabic(bookMessage(""));

  for (const message of messages) {
    if (message.role === "user") {
      const text = textOf(message);
      const words = wordsOf(text);

      if (hasWord(words, FEMALE_OWN) || saysSelf(words, FEMALE_SELF)) ownGender.female = true;
      if (hasWord(words, MALE_OWN) || saysSelf(words, MALE_SELF)) ownGender.male = true;

      // the answer to the gender question
      if (askedGender) {
        if (hasPhrase(text, ANY_ANSWERS) || words.join(" ") === "اي") state.consultantGender = "ANY";
        else if (hasWord(words, FEMALE_ANSWER)) state.consultantGender = "FEMALE";
        else if (hasWord(words, MALE_ANSWER)) state.consultantGender = "MALE";
      }

      const asks = words.length <= SHORT_ANSWER_WORDS || hasWord(words, ASKS_WORDS);
      if (hasWord(words, HURRY_WORDS) || hasPhrase(text, HURRY_PHRASES) || (asks && hasWord(words, NOW_WORDS))) state.when = "now";
      else if (asks && hasWord(words, TODAY_WORDS)) state.when = "today";
      else if (asks && hasWord(words, TOMORROW_WORDS)) state.when = "tomorrow";

      if (hasWord(words, FAMILY_LAW_WORDS) || hasPhrase(text, FAMILY_LAW_PHRASES)) state.familyLaw = true;

      // a card's book button, or the same words typed: a consultant already named in the chat
      const typed = foldArabic(text);
      if (typed.startsWith(bookPrefix)) {
        const asked = nameKey(typed.slice(bookPrefix.length));
        for (const [cid, name] of names)
          if (asked && nameKey(name) === asked) state.chosen = { cid, name };
      }
      askedGender = false;
      continue;
    }

    askedGender = false;
    for (const part of message.parts as Part[]) {
      if (part.type === "text") {
        const text = foldArabic(part.text ?? "");
        if (text.includes(GENDER_QUESTION)) askedGender = true;
        if (FAMILY_LAW_OFFER.some((w) => text.includes(w))) state.familyLawOffered = true;
        continue;
      }
      if (!part.type.startsWith("tool-")) continue;
      const tool = part.type.slice("tool-".length);
      const input = isObj(part.input) ? part.input : {};
      const output = part.output;

      if (tool === "searchConsultants") {
        if (!input.name && nameOf(input.need)) state.topic = nameOf(input.need);
        const not = nameOf(input.notNeed);
        if (not && !state.excluded.includes(not)) state.excluded.push(not);
        if (input.gender === "MALE" || input.gender === "FEMALE") state.consultantGender = input.gender;
        if (input.clientGender === "MALE" || input.clientGender === "FEMALE") searchedClientGender = input.clientGender;
        if (input.category === "LAW") state.familyLawOffered = true;
        const found = isObj(output) && Array.isArray(output.consultants) ? output.consultants : [];
        for (const c of found) {
          const cid = isObj(c) ? cidOf(c.cid) : null;
          if (!cid) continue;
          const name = nameOf((c as Obj).name);
          if (name) names.set(cid, name);
          if (!state.shown.includes(cid)) state.shown.push(cid);
        }
        // today's slots: the latest search with the flag decides
        const flagged = found.filter((c): c is Obj => isObj(c) && typeof c.hasSlotToday === "boolean");
        if (flagged.length > 0)
          state.noSlotsToday = flagged.every(
            (c) => c.hasSlotToday === false && (!isObj(c.nextSlot) || (typeof c.nextSlot.date === "string" && c.nextSlot.date > today)),
          );
        continue;
      }

      if (tool === "showSafety") {
        const kind = (isObj(output) ? output.kind : undefined) ?? input.kind;
        if ((kind === "crisis" || kind === "abuse") && !state.safety.includes(kind)) state.safety.push(kind);
        continue;
      }

      // a consultant picked: his card, his times, his packages, a booking summary with him
      if (tool === "getConsultant" || tool === "getAvailableTimes" || tool === "getConsultantPackages" || tool === "prepareBooking") {
        const named = consultantIn(output);
        const cid = named?.cid ?? cidOf(input.cid);
        const name = named?.name ?? (cid ? (names.get(cid) ?? null) : null);
        if (cid && name) {
          names.set(cid, name);
          state.chosen = { cid, name };
        }
        if (tool === "getAvailableTimes" && typeof input.date === "string") state.day = input.date;
      }
    }
  }

  state.clientGender =
    ownGender.female && !ownGender.male ? "FEMALE" : ownGender.male && !ownGender.female ? "MALE" : searchedClientGender;
  return state;
}

/**
 * the flagged level is a card this conversation already showed: an abuse card shown before isn't
 * sent again (the agent answers, its rules say when to show it once more). a crisis is always
 * answered with its card
 * @param level the pre-check's level
 * @param state the conversation's state
 */
export const repeatedSafety = (level: SafetyLevel, state: ChatState): boolean =>
  level === "abuse" && state.safety.includes("abuse");

/**
 * the "known so far" block of the instructions, or null when nothing is known. a consultant's chat
 * gets the safety line only
 * @param state the conversation's state
 * @param mode the request's mode
 */
export function knownBlock(state: ChatState, mode: AgentMode): string | null {
  const lines: string[] = [];
  if (mode !== "consultant") {
    if (state.topic) lines.push(`- Topic: ${state.topic}`);
    if (state.excluded.length > 0) lines.push(`- Not about: ${state.excluded.join("، ")}`);
    if (state.consultantGender === "ANY")
      lines.push("- Consultant gender: any (the client has no preference: never ask it again; search without gender)");
    else if (state.consultantGender) lines.push(`- Consultant gender: ${state.consultantGender} (never ask it again)`);
    if (state.clientGender)
      lines.push(
        `- The client is ${state.clientGender === "FEMALE" ? "a woman: feminine forms in every reply (تفضّلين، تبين، يناسبك)" : "a man: masculine forms in every reply"}`,
      );
    if (state.when === "now" || state.when === "today")
      lines.push(
        `- When: ${state.when === "now" ? "now (الحين)" : "today (اليوم)"}: search with soon true (today's soonest times first), and show the instant booking card (getServices with "instant") with the consultants. Never ask when.`,
      );
    else if (state.when === "tomorrow") lines.push("- When: tomorrow (بكرة). Never ask when.");
    if (state.noSlotsToday && (state.when === "now" || state.when === "today"))
      lines.push(
        "- No slots today: none of the consultants shown has a free time today. Never say متوفر اليوم or that anyone is free today: say plainly «ما فيه مواعيد اليوم، أقرب موعد …» with the real soonest time from the cards (nextSlot).",
      );
    if (state.day) lines.push(`- Day asked for times: ${state.day}`);
    if (state.chosen)
      lines.push(
        `- Chosen consultant: ${state.chosen.name} (cid ${state.chosen.cid}). The default from now on (see Chosen consultant).`,
      );
    if (state.shown.length > 0) lines.push(`- Consultants already shown (cids): ${state.shown.join(", ")}`);
    if (state.familyLaw && !state.familyLawOffered)
      lines.push(
        '- Family law: the client spoke of custody, child support, visitation or an ex who doesn\'t pay. With the family consultants, offer in one line a family-law consultant too (قضايا الأسرة), once.',
      );
  }
  if (state.safety.includes("abuse"))
    lines.push(
      "- The abuse safety card was already shown. Call showSafety with kind abuse again only when the latest message tells of new violence or abuse not told before; otherwise no card: one short caring line, then carry on.",
    );
  if (state.safety.includes("crisis")) lines.push("- The crisis safety card was already shown in this conversation.");
  if (lines.length === 0) return null;
  return `## Known so far\nKept by the server from this conversation: the only truth about what the client already said. Never ask for anything listed here.\n${lines.join("\n")}`;
}
