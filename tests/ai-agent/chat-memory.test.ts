/* eslint-disable @typescript-eslint/no-explicit-any */
// shwerni ai agent: the conversation's memory. the history within its token budget (history.ts:
// tool results made smaller and left out first, the client's words last), the state the server
// keeps from the conversation (chat-state.ts: the known-so-far block, the repeated safety card),
// the usage outcome of a repeated card, and the guest's daily messages. the live guest chat of
// 2026-12-30 is the fixture: its gender question came twice and its abuse card twice
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { compactToolValue, estimateTokens, fitHistory } from "@/lib/ai-agent/history";
import { conversationState, knownBlock, repeatedSafety } from "@/lib/ai-agent/chat-state";
import { timesTodayInstruction, todayInstruction } from "@/lib/ai-agent/tools";
import { turnOutcome } from "@/lib/ai-agent/usage-log";
import { newTurnMeter } from "@/lib/ai-agent/usage";
import { AI_AGENT_GUEST_MESSAGES_DAY } from "@/constants/ai-agent/limits";
import { AiAgentOutcome } from "@/lib/generated/prisma/enums";

// ─── model messages ───────────────────────────────────────────────────────────

const userMsg = (text: string) => ({ role: "user", content: [{ type: "text", text }] }) as any;
const assistantMsg = (text: string, call?: { id: string; name: string }) =>
  ({
    role: "assistant",
    content: [
      ...(call ? [{ type: "tool-call", toolCallId: call.id, toolName: call.name, input: {} }] : []),
      { type: "text", text },
    ],
  }) as any;
const toolMsg = (id: string, name: string, value: unknown) =>
  ({ role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: name, output: { type: "json", value } }] }) as any;

// a search's model view: 3 cards, 3 behind the chip, and its long instruction
const consultant = (cid: number) => ({
  cid,
  name: `مستشارة ${cid}`,
  title: "استشارات أسرية",
  audience: "BOTH",
  category: "FAMILY",
  specialties: ["الانفصال والطلاق", "الطلاق العاطفي", "احتواء زوجي", "اضطرابات المراهقين"],
  rate: 5,
  reviews: 12,
  nextSlot: "اليوم 04:30 صباحاً",
  hasDiscount: false,
});
const search = (from: number) => ({
  note: null,
  consultants: [consultant(from), consultant(from + 1), consultant(from + 2)],
  more: [consultant(from + 3), consultant(from + 4), consultant(from + 5)],
  instruction: "The cards show these consultants with their names. ".repeat(4),
});

// a conversation of `turns` searches, each turn a client message, a search and a reply
function conversation(turns: number) {
  const out: any[] = [];
  for (let i = 0; i < turns; i++) {
    out.push(userMsg(`رسالة العميلة رقم ${i}`));
    out.push(assistantMsg("", { id: `c${i}`, name: "searchConsultants" }));
    out.push(toolMsg(`c${i}`, "searchConsultants", search(i * 10 + 1)));
    out.push(assistantMsg(`أي واحد يناسبك؟ ${i}`));
  }
  out.push(userMsg("الرسالة الأخيرة"));
  return out;
}

const valueAt = (messages: any[], index: number) => messages[index].content[0].output.value;

describe("fitHistory", () => {
  test("under the budget: the whole conversation, unchanged", () => {
    const messages = conversation(2);
    assert.deepEqual(fitHistory(messages, 100_000), messages);
  });

  test("over it: the oldest tool result is made smaller first, the newest kept whole, and the input never changes", () => {
    const messages = conversation(3);
    const before = JSON.stringify(messages);
    const total = estimateTokens(messages);
    const firstSize = estimateTokens(messages[2]);
    const fitted = fitHistory(messages, total - firstSize / 2);
    assert.equal(JSON.stringify(messages), before);
    assert.equal(fitted.length, messages.length);
    // the oldest search: cids and names only, no instruction
    assert.deepEqual(valueAt(fitted, 2), {
      note: null,
      consultants: [1, 2, 3, 4, 5, 6].map((cid) => ({ cid, name: `مستشارة ${cid}` })),
    });
    // the newest search is still the full model view
    assert.deepEqual(valueAt(fitted, 10), valueAt(messages, 10));
  });

  test("further over: tool results are left out, a search keeping its cids (never shown again)", () => {
    const messages = conversation(3);
    const words = messages.filter((m) => m.role !== "tool").reduce((n, m) => n + estimateTokens(m), 0);
    // every search left out (the later ones' two-digit cids: a few tokens more each)
    const omitted = estimateTokens(toolMsg("c0", "searchConsultants", { omitted: true, consultants: [1, 2, 3, 4, 5, 6].map((cid) => ({ cid })) }));
    const fitted = fitHistory(messages, words + 3 * omitted + 12);
    assert.equal(fitted.length, messages.length);
    assert.deepEqual(valueAt(fitted, 2), { omitted: true, consultants: [1, 2, 3, 4, 5, 6].map((cid) => ({ cid })) });
    // every client message and reply is still there, word for word
    const texts = (list: any[]) => list.filter((m) => m.role !== "tool").map((m) => JSON.stringify(m.content.filter((p: any) => p.type === "text")));
    assert.deepEqual(texts(fitted), texts(messages));
  });

  test("only when the words alone are over it: the oldest turns go whole, the latest client message stays", () => {
    const messages = conversation(4);
    const fitted: any[] = fitHistory(messages, 120);
    assert.equal(fitted[0].role, "user");
    assert.deepEqual(fitted.at(-1), messages.at(-1));
    assert.ok(fitted.length < messages.length);
    // never a tool result without its call: each turn goes whole
    const calls = new Set(fitted.flatMap((m: any) => m.content.filter((p: any) => p.type === "tool-call").map((p: any) => p.toolCallId)));
    for (const m of fitted)
      for (const p of m.content) if (p.type === "tool-result") assert.ok(calls.has(p.toolCallId), p.toolCallId);
  });

  test("a consultant's compact view: cid, name and audience", () => {
    assert.deepEqual(compactToolValue("getConsultant", { found: true, ...consultant(7), about: "نبذة طويلة" }), {
      found: true,
      cid: 7,
      name: "مستشارة 7",
      audience: "BOTH",
    });
    // another tool: its short fields, no long strings, lists cut
    const small = compactToolValue("getServices", { available: Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, label: "x" })), note: "y".repeat(200) }) as any;
    assert.equal(small.available.length, 6);
    assert.equal(small.note, undefined);
  });
});

// ─── the live chat as ui messages ─────────────────────────────────────────────

const u = (id: string, text: string) => ({ id, role: "user", parts: [{ type: "text", text }] }) as any;
const a = (id: string, parts: any[]) => ({ id, role: "assistant", parts }) as any;
const text = (t: string) => ({ type: "text", text: t });
const tool = (name: string, input: any, output: any) => ({ type: `tool-${name}`, toolCallId: `${name}-${Math.random()}`, state: "output-available", input, output });
const card = (cid: number, name: string, gender = "FEMALE") => ({ cid, name, gender, audience: "BOTH" });
const abuseCard = tool("showSafety", { kind: "abuse" }, { kind: "abuse", numbers: [] });

// the chat up to the advice question (its client messages as she wrote them)
const liveChat = [
  u("1", "أحتاج أحد أتكلم معه اليوم"),
  a("2", [text("وش الموضوع باختصار؟")]),
  u("3", "أنا مطلقه والأطفال من سن ١٠ و ١١ سنه مع والدهم للأسف"),
  a("4", [text("تفضّلين مستشار ولا مستشارة؟")]),
  u("5", "اي شيء"),
  a("6", [
    tool(
      "searchConsultants",
      { need: "طلاق وأطفال", soon: true, category: "FAMILY", clientGender: "FEMALE" },
      { note: null, consultants: [card(480, "زهراء المسلم"), card(235, "محمد البلوي", "MALE"), card(270, "أ. نوال حميد الحربي")] },
    ),
    text("أي واحد يناسبك؟"),
  ]),
  u("7", "والأب الان اختلس وخرج خارج البلد"),
  a("8", [text("الله يعينك"), abuseCard]),
  u("9", "ولا يوجد عندي امكانية للصرف عليهم والأب لا يتعاون واحس الاطفال كاننهم اعدائي"),
  a("10", [text("صعب عليك هالحمل")]),
  u("11", "أبغى أحجز مع أ. نوال حميد الحربي"),
];

describe("conversationState", () => {
  test("the live chat: everything she already said, kept by code", () => {
    const state = conversationState(liveChat);
    assert.equal(state.topic, "طلاق وأطفال");
    assert.equal(state.consultantGender, "ANY");
    assert.equal(state.clientGender, "FEMALE");
    assert.equal(state.when, "today");
    assert.deepEqual(state.chosen, { cid: 270, name: "أ. نوال حميد الحربي" });
    assert.deepEqual(state.shown, [480, 235, 270]);
    assert.deepEqual(state.safety, ["abuse"]);
    assert.equal(state.familyLaw, true);
    assert.equal(state.familyLawOffered, false);
  });

  test("the consultant's tools set the chosen one; a law search counts as the family-law offer", () => {
    const state = conversationState([
      ...liveChat,
      a("12", [tool("getAvailableTimes", { cid: 480, date: "2026-12-31" }, { consultant: { cid: 480, name: "زهراء المسلم" } })]),
      u("13", "وأبغى محامي للحضانة"),
      a("14", [tool("searchConsultants", { category: "LAW", need: "حضانة ونفقة", clientGender: "FEMALE" }, { note: null, consultants: [] })]),
    ]);
    assert.deepEqual(state.chosen, { cid: 480, name: "زهراء المسلم" });
    assert.equal(state.day, "2026-12-31");
    assert.equal(state.familyLawOffered, true);
  });

  test("the client's own words set her gender over the model's guess; both genders read as unclear", () => {
    const guess = a("2", [tool("searchConsultants", { need: "قلق", clientGender: "MALE" }, { note: null, consultants: [] })]);
    assert.equal(conversationState([u("1", "زوجي ما يكلمني"), guess]).clientGender, "FEMALE");
    assert.equal(conversationState([u("1", "قلق"), guess]).clientGender, "MALE");
    assert.equal(conversationState([u("1", "زوجي وزوجتي")]).clientGender, null);
    // "زوجية" is not "زوجي"
    assert.equal(conversationState([u("1", "مشاكل زوجية")]).clientGender, null);
  });

  test("a gender answer counts only after the gender question; a search's gender wins later", () => {
    assert.equal(conversationState([u("1", "اي شيء")]).consultantGender, null);
    assert.equal(conversationState([a("1", [text("تفضّل مستشار ولا مستشارة؟")]), u("2", "مستشارة")]).consultantGender, "FEMALE");
    const later = [
      a("1", [text("تفضّل مستشار ولا مستشارة؟")]),
      u("2", "ما يفرق"),
      a("3", [tool("searchConsultants", { need: "قلق", gender: "MALE", clientGender: "UNKNOWN" }, { note: null, consultants: [] })]),
    ];
    assert.equal(conversationState(later).consultantGender, "MALE");
  });

  test("when: the latest message that asks for it; a time word in a story isn't one", () => {
    assert.equal(conversationState([u("1", "اليوم"), u("2", "لا، بكرة أحسن")]).when, "tomorrow");
    assert.equal(conversationState([u("1", "أبغى أحد الحين")]).when, "now");
    assert.equal(conversationState([u("1", "قلق")]).when, null);
    assert.equal(conversationState([u("1", "والأب الان اختلس وخرج خارج البلد")]).when, null);
    assert.equal(conversationState([u("1", "اليوم"), u("2", "والأب الان اختلس وخرج خارج البلد")]).when, "today");
  });
});

describe("repeatedSafety", () => {
  const shown = conversationState(liveChat);
  test("an abuse card already shown isn't sent again; a crisis always is", () => {
    assert.equal(repeatedSafety("abuse", shown), true);
    assert.equal(repeatedSafety("crisis", shown), false);
    assert.equal(repeatedSafety("harm_others", shown), false);
    assert.equal(repeatedSafety("abuse", conversationState(liveChat.slice(0, 7))), false);
  });

  test("its usage row keeps the level, with the agent's outcome", () => {
    const meter = newTurnMeter();
    meter.safety.level = "abuse";
    assert.equal(turnOutcome(meter).outcome, AiAgentOutcome.SAFETY);
    meter.safety.repeated = true;
    assert.equal(turnOutcome(meter).outcome, AiAgentOutcome.OK);
  });
});

describe("knownBlock", () => {
  test("the live chat's block: never asks again what she said", () => {
    const block = knownBlock(conversationState(liveChat), "guest") ?? "";
    for (const line of [
      "## Known so far",
      "- Topic: طلاق وأطفال",
      "- Consultant gender: any",
      "- The client is a woman",
      "- When: today (اليوم)",
      "- Chosen consultant: أ. نوال حميد الحربي (cid 270)",
      "- Consultants already shown (cids): 480, 235, 270",
      "- Family law:",
      "- The abuse safety card was already shown",
    ])
      assert.ok(block.includes(line), line);
  });

  test("nothing known: no block; a consultant's chat gets the safety line only", () => {
    assert.equal(knownBlock(conversationState([u("1", "السلام عليكم")]), "guest"), null);
    const consultantBlock = knownBlock(conversationState(liveChat), "consultant") ?? "";
    assert.ok(consultantBlock.includes("abuse safety card"));
    assert.ok(!consultantBlock.includes("Topic"));
  });
});

// ─── today's slots ────────────────────────────────────────────────────────────

const TODAY = "2026-12-31";
const slotCard = (cid: number, date: string | null, hasSlotToday: boolean) => ({
  cid,
  name: `مستشارة ${cid}`,
  nextSlot: date ? { date, time: "10:00", label: date === TODAY ? "اليوم 10:00 صباحاً" : "بكرة 10:00 صباحاً" } : null,
  hasSlotToday,
});
const todaySearch = (cards: any[]) => [
  u("1", "أحتاج جلسة اليوم"),
  a("2", [tool("searchConsultants", { soon: true, clientGender: "UNKNOWN" }, { note: null, consultants: cards })]),
];

describe("no slots today", () => {
  test("the latest search with none today: the known block says so, with the plain line", () => {
    const state = conversationState(todaySearch([slotCard(1, "2027-01-01", false), slotCard(2, null, false)]), TODAY);
    assert.equal(state.noSlotsToday, true);
    const block = knownBlock(state, "guest") ?? "";
    assert.ok(block.includes("- No slots today"));
    assert.ok(block.includes("ما فيه مواعيد اليوم، أقرب موعد"));
  });

  test("one slot today, an older day's search, or no today request: no line", () => {
    assert.equal(conversationState(todaySearch([slotCard(1, "2027-01-01", false), slotCard(2, TODAY, true)]), TODAY).noSlotsToday, false);
    // a search of an earlier day whose next time is today says nothing about today
    assert.equal(conversationState(todaySearch([slotCard(1, TODAY, false)]), TODAY).noSlotsToday, false);
    // cards saved before the flag
    assert.equal(conversationState(todaySearch([{ cid: 1, name: "س", nextSlot: null }]), TODAY).noSlotsToday, false);
    const thursday = [u("1", "قلق"), ...todaySearch([slotCard(1, "2027-01-01", false)]).slice(1)];
    const state = conversationState(thursday, TODAY);
    assert.equal(state.noSlotsToday, true);
    assert.ok(!(knownBlock(state, "guest") ?? "").includes("No slots today"));
  });

  test("the latest search decides", () => {
    const chat = [
      ...todaySearch([slotCard(1, "2027-01-01", false)]),
      u("3", "غيرهم"),
      a("4", [tool("searchConsultants", { soon: true, clientGender: "UNKNOWN" }, { note: null, consultants: [slotCard(2, TODAY, true)] })]),
    ];
    assert.equal(conversationState(chat, TODAY).noSlotsToday, false);
  });
});

describe("the tools' today line", () => {
  const card = (date: string | null, hasSlotToday: boolean, label = "بكرة 12:00 صباحاً") =>
    ({ nextSlot: date ? { date, time: "00:00", label } : null, hasSlotToday }) as any;

  test("a search with none today: the plain line with the real soonest time", () => {
    const line = todayInstruction([card("2027-01-02", false, "السبت 02-01 · 09:00 صباحاً"), card("2027-01-01", false), card(null, false)]) ?? "";
    assert.ok(line.includes("«ما فيه مواعيد اليوم، أقرب موعد بكرة 12:00 صباحاً»"), line);
    assert.ok(line.includes("Never say متوفر اليوم"));
  });

  test("every shown card today: may say so; only some: never «متوفرين اليوم» about the cards; no cards: nothing", () => {
    const now = card(TODAY, true, "اليوم 10:00 مساءً");
    // the three shown are today; the ones behind the chip don't count
    assert.ok((todayInstruction([now, now, now, card("2027-01-01", false)]) ?? "").includes("Every card shown"));
    const some = todayInstruction([now, card("2027-01-01", false), card("2027-01-01", false)]) ?? "";
    assert.ok(some.includes("Only some") && some.includes("no متوفرين اليوم"), some);
    assert.equal(todayInstruction([]), null);
  });

  test("a consultant's times today: none → the plain line with the first alternative; another day → nothing", () => {
    const none = timesTodayInstruction({ hasSlotToday: false, alternatives: [{ label: "بكرة 08:00 صباحاً" }] }) ?? "";
    assert.ok(none.includes("«ما فيه مواعيد اليوم، أقرب موعد بكرة 08:00 صباحاً»"), none);
    assert.equal(timesTodayInstruction({ hasSlotToday: true, alternatives: [] }), null);
    assert.equal(timesTodayInstruction({ alternatives: [] }), null);
  });
});

describe("the guest's daily messages", () => {
  test("20 per guest cookie", () => {
    assert.equal(AI_AGENT_GUEST_MESSAGES_DAY.limit, 20);
  });
});
