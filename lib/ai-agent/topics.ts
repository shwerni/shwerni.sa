// shwerni ai agent: a client's need read against the topic map (constants/ai-agent/topics.ts):
// the topics it is about, the topics it says it is not about ("مش الانفصال"), and its plain words
// when no topic fits; then how well a consultant's specialties cover it. pure, no server imports

// constants
import {
  AGENT_TOPICS,
  GENERIC_NEED_WORDS,
  NEGATION_ENDS,
  NEGATION_LEADS,
  NEGATION_MARKERS,
  NEGATION_SPAN,
  type AgentTopic,
} from "@/constants/ai-agent/topics";

// prisma types
import type { Categories } from "@/lib/generated/prisma/enums";
import {
  NEGATIVE_TOPIC_PENALTY,
  TITLE_TOPIC_SCORE,
  TOPIC_RANK_FLOOR,
  TOPIC_RANK_STEP,
} from "@/constants/ai-agent/limits";

// lib
import { arabicKeywords, foldArabic } from "@/lib/ai-agent/arabic";

// the endings a client's word may add to a term's word (folded): pronouns, plurals, the feminine.
// anything else is another word: "اختي" never matches اختيار, nor "اكل" اكلم
const SUFFIXES = new Set([
  "", "ي", "ه", "ها", "هم", "هن", "هما", "نا", "ني", "ك", "كم", "ت", "تم", "وا", "ات", "ين", "ون", "ان", "انه",
  "يه", "يها", "يهم", "يات", "يين", "تي", "ته", "تها", "تهم", "تنا", "تك",
]);

// a word without the article and a joined و / ب / ف / ك / ل before it
function base(word: string): string {
  if (word.length > 5 && /^[وبفك]ال/.test(word)) return word.slice(3);
  if (word.length > 4 && word.startsWith("لل")) return word.slice(2);
  if (word.length > 4 && word.startsWith("ال")) return word.slice(2);
  return word;
}

// the forms a client's word is tried in: as written, without the article, without a joined letter
function forms(word: string): string[] {
  const out = new Set([word, base(word)]);
  if (word.length >= 3 && /^[وبفل]/.test(word)) {
    out.add(word.slice(1));
    out.add(base(word.slice(1)));
  }
  return [...out];
}

// a term's word against a client's word: the same word plus one of SUFFIXES; a word ending in ة
// (folded ه) also with its ت form before an ending (وظيفه → وظيفتي)
function wordMatches(term: string, word: string): boolean {
  return forms(word).some((f) => {
    if (f.startsWith(term) && SUFFIXES.has(f.slice(term.length))) return true;
    if (!term.endsWith("ه")) return false;
    const stem = `${term.slice(0, -1)}ت`;
    return f.startsWith(stem) && f.length > stem.length && SUFFIXES.has(f.slice(stem.length));
  });
}

const words = (text: string) => foldArabic(text).split(" ").filter(Boolean);

// every term of every topic as words, longest first: a longer term takes its words before a shorter
// one can ("طلاق عاطفي" before "طلاق")
const TERMS = AGENT_TOPICS.flatMap((topic) => {
  const notWords = new Set((topic.notWords ?? []).map((w) => base(foldArabic(w))));
  return topic.terms.map((term) => ({ topic, notWords, words: words(term).map(base) }));
})
  .filter((t) => t.words.length > 0)
  .sort((a, b) => b.words.length - a.words.length || b.words.join("").length - a.words.join("").length);

// a term's words at a position of some words
const termAt = (term: string[], tokens: string[], i: number) =>
  i + term.length <= tokens.length && term.every((w, j) => wordMatches(w, tokens[i + j]));

// a topic's required words, folded: it counts only when one of them is in the need too
const REQUIRES = new Map(
  AGENT_TOPICS.filter((t) => t.requires?.length).map((t) => [t, t.requires!.map((r) => words(r).map(base))]),
);

const MARKERS = NEGATION_MARKERS.map(words).sort((a, b) => b.length - a.length);
const ENDS = new Set(NEGATION_ENDS.map((w) => foldArabic(w)));
const LEADS = new Set(NEGATION_LEADS.map((w) => foldArabic(w)));
const GENERIC = new Set(GENERIC_NEED_WORDS.map((w) => base(foldArabic(w))));

/**
 * the topics in some words, and which words they took
 * @param tokens folded words of one part of the need
 */
function topicsIn(tokens: string[]): { topics: AgentTopic[]; used: boolean[] } {
  const used = tokens.map(() => false);
  const topics: AgentTopic[] = [];
  for (const term of TERMS) {
    const n = term.words.length;
    for (let i = 0; i + n <= tokens.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      if (!termAt(term.words, tokens, i)) continue;
      // a word the topic never takes ("عقدة" for the contracts)
      if (tokens.slice(i, i + n).some((t) => forms(t).some((f) => term.notWords.has(f)))) continue;
      for (let j = i; j < i + n; j++) used[j] = true;
      if (!topics.includes(term.topic)) topics.push(term.topic);
    }
  }
  return { topics, used };
}

// the negation marker at a word, as its length in words (0: none)
function markerAt(tokens: string[], i: number): number {
  const marker = MARKERS.find((m) => m.every((w, j) => tokens[i + j] === w));
  return marker?.length ?? 0;
}

/**
 * a clause split into what it is about and what it says it is not about: a marker followed by a
 * definite word (or عن / موضوع and one) makes its next words negative (at most NEGATION_SPAN, up
 * to an end word); anything else is positive
 * @param clause one clause of the need (no punctuation inside)
 */
function splitClause(clause: string[]): { positive: string[][]; negative: string[][] } {
  const positive: string[][] = [];
  const negative: string[][] = [];
  let run: string[] = [];
  let i = 0;
  while (i < clause.length) {
    const m = markerAt(clause, i);
    const lead = m > 0 && LEADS.has(clause[i + m]) ? 1 : 0;
    const next = clause[i + m + lead];
    if (m === 0 || !next || !/^(ال|[وبفل]ال)/.test(next)) {
      run.push(clause[i]);
      i += 1;
      continue;
    }
    if (run.length) positive.push(run);
    run = [];
    i += m + lead;
    const span: string[] = [];
    while (i < clause.length && span.length < NEGATION_SPAN && !ENDS.has(clause[i]) && markerAt(clause, i) === 0) {
      span.push(clause[i]);
      i += 1;
    }
    if (span.length) negative.push(span);
  }
  if (run.length) positive.push(run);
  return { positive, negative };
}

export type ParsedNeed = {
  // the topics the need is about, the one found by the longest term first
  positive: AgentTopic[];
  // the topics the client said it is not about (never also positive)
  negative: AgentTopic[];
  // the need's own words when no topic fits (folded, without filler and generic words)
  words: string[];
};

/**
 * a need as topics: what it is about, what it is not about, and its plain words when no topic fits
 * @param need the client's need, as the model wrote it from their words
 * @param notNeed what the client said it is not about (the model's notNeed), all of it negative
 */
export function parseNeed(need?: string, notNeed?: string): ParsedNeed {
  const positive: AgentTopic[] = [];
  const negative: AgentTopic[] = [];
  const leftover: string[] = [];
  const all: string[][] = [];
  const add = (list: AgentTopic[], topics: AgentTopic[]) => {
    for (const t of topics) if (!list.includes(t)) list.push(t);
  };

  for (const clause of (need ?? "").split(/[،,.؛;!?؟\n]+/)) {
    const parts = splitClause(words(clause));
    all.push(...parts.positive);
    for (const run of parts.positive) {
      const { topics, used } = topicsIn(run);
      add(positive, topics);
      leftover.push(...run.filter((_, i) => !used[i]));
    }
    for (const run of parts.negative) add(negative, topicsIn(run).topics);
  }
  for (const clause of (notNeed ?? "").split(/[،,.؛;!?؟\n]+/)) add(negative, topicsIn(words(clause)).topics);

  // a topic with required words counts only when one of them is in the need too
  const met = (topic: AgentTopic) =>
    !REQUIRES.has(topic) ||
    REQUIRES.get(topic)!.some((req) => all.some((run) => run.some((_, i) => termAt(req, run, i))));

  // who the need is about counts only when nothing says what it is about
  const about = positive.filter((t) => !negative.includes(t) && met(t));
  const what = about.filter((t) => !t.context);
  return {
    positive: what.length > 0 ? what : about,
    negative: negative.filter((t) => !t.context),
    words: arabicKeywords(leftover.join(" ")).filter((w) => !GENERIC.has(base(w))),
  };
}

/**
 * the need's topics of the searched category, when it has any ("قضية حضانة عيالي" in a legal
 * search is custody, not children's behaviour); otherwise all of them
 * @param need the parsed need
 * @param category the searched category, if any
 */
export function focusNeed(need: ParsedNeed, category: Categories | undefined): ParsedNeed {
  if (!category) return need;
  const own = need.positive.filter((t) => t.category === category);
  return own.length > 0 ? { ...need, positive: own } : need;
}

export type SpecialtyMatch = {
  // 0..1: how well the specialties and title cover the need; no need: 0.5 (neutral)
  score: number;
  // the consultant's specialty that matched best (the card's why line), or null
  matched: string | null;
  // his specialties, the matched ones first and the ones of a topic the client excluded last
  ordered: string[];
};

/**
 * how well a consultant covers a need. per topic: his best specialty of the topic's list (the
 * first counts 1, each next one TOPIC_RANK_STEP less, down to TOPIC_RANK_FLOOR), else
 * TITLE_TOPIC_SCORE when his title has one of its terms, else 0; the topics' mean. no topic: the
 * share of the need's words in his specialties (1) or title (0.5). a specialty of an excluded
 * topic's first one takes NEGATIVE_TOPIC_PENALTY off
 * @param need the parsed need (parseNeed)
 * @param specialties his specialty names
 * @param title his title
 */
export function specialtyMatch(need: ParsedNeed, specialties: string[], title: string): SpecialtyMatch {
  const has = new Set(specialties);
  let score = 0.5;
  let matched: string | null = null;
  let bestWeight = 0;
  const preferred: string[] = [];

  if (need.positive.length > 0) {
    const titleTokens = words(title);
    const scores = need.positive.map((topic) => {
      let best = 0;
      topic.specialties.forEach((name, rank) => {
        if (!has.has(name)) return;
        if (!preferred.includes(name)) preferred.push(name);
        const weight = Math.max(TOPIC_RANK_FLOOR, 1 - TOPIC_RANK_STEP * rank);
        if (weight > best) best = weight;
        if (weight > bestWeight) {
          bestWeight = weight;
          matched = name;
        }
      });
      if (best > 0) return best;
      return topicsIn(titleTokens).topics.includes(topic) ? TITLE_TOPIC_SCORE : 0;
    });
    score = scores.reduce((s, x) => s + x, 0) / scores.length;
  } else if (need.words.length > 0) {
    const folded = specialties.map((s) => ({ name: s, text: foldArabic(s) }));
    const titleText = foldArabic(title);
    let bestHits = 0;
    for (const s of folded) {
      const hits = need.words.filter((w) => s.text.includes(w)).length;
      if (hits > bestHits) {
        bestHits = hits;
        matched = s.name;
      }
    }
    if (matched) preferred.push(matched);
    const parts = need.words.map((w): number => (folded.some((s) => s.text.includes(w)) ? 1 : titleText.includes(w) ? 0.5 : 0));
    score = parts.reduce((s, x) => s + x, 0) / parts.length;
  }

  const excluded = need.negative.flatMap((t) => t.specialties).filter((name) => has.has(name) && !preferred.includes(name));
  if (need.negative.some((t) => has.has(t.specialties[0]) && !preferred.includes(t.specialties[0])))
    score = Math.max(0, score - NEGATIVE_TOPIC_PENALTY);

  const rest = specialties.filter((s) => !preferred.includes(s) && !excluded.includes(s));
  return { score, matched, ordered: [...preferred, ...rest, ...excluded] };
}
