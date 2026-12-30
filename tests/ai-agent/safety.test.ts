/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: safety. the pre-check (safety-check.ts) with the model stubbed: what it reads,
// its failure and timeout (the agent runs; the log never has the message), the fixed reply the chat
// route streams for a flagged message (safety-response.ts), the parallel turn (agentTurn: the agent
// held until the check answers, aborted and its tools blocked for a flagged message), the stop after
// a crisis card, and the card's fixed lines
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// stand-ins: the model calls and the services catalogue
// ---------------------------------------------------------------------------------------------
const realAi = require("ai");
const realLimits = require("@/constants/ai-agent/limits");

const calls = {
  generate: [] as any[],
  stream: 0,
  // the agent's streamText options (its abort signal)
  streamOptions: null as any,
  level: "none" as string,
  generateError: null as Error | null,
  // the classifier waits for its abort signal (a timeout)
  hang: false,
  // only the first call fails ("error") or times out ("hang"); the retry answers with level
  firstFails: null as "error" | "hang" | null,
  // the classifier waits for this before it answers (null: answers right away)
  gate: null as Promise<void> | null,
  // what the agent's tool calls got: "ran" (the real execute) or the error's name
  tool: [] as string[],
};

// the agent's reply in the stub: one text part
const AGENT_TEXT = "أهلاً، كيف أقدر أساعدك؟";

stubModule("ai", {
  ...realAi,
  generateText: async (options: any) => {
    calls.generate.push(options);
    const first = calls.generate.length === 1;
    if (calls.hang || (first && calls.firstFails === "hang"))
      return new Promise((_, reject) => options.abortSignal.addEventListener("abort", () => reject(options.abortSignal.reason)));
    if (calls.gate) await calls.gate;
    if (calls.generateError) throw calls.generateError;
    if (first && calls.firstFails === "error") throw new Error("down");
    return { output: { level: calls.level } };
  },
  streamText: (options: any) => {
    calls.stream++;
    calls.streamOptions = options;
    return { stream: null };
  },
  // the agent's ui stream: it calls the probe tool (if the request has one), then writes its text
  toUIMessageStream: ({ tools }: any) =>
    new ReadableStream({
      async start(controller) {
        if (tools.probe)
          await tools.probe.execute({}, {}).then(
            () => calls.tool.push("ran"),
            (error: Error) => calls.tool.push(error.name),
          );
        for (const chunk of [
          { type: "start" },
          { type: "start-step" },
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: AGENT_TEXT },
          { type: "text-end", id: "t" },
          { type: "finish-step" },
          { type: "finish" },
        ])
          controller.enqueue(chunk);
        controller.close();
      },
    }),
});
stubModule("@/constants/ai-agent/limits", { ...realLimits, SAFETY_CHECK_TIMEOUT_MS: 50 });
stubModule("@/constants/ai-agent/services", {
  getAvailableServices: async (keys: string[]) =>
    keys.map((key) => ({ key, label: "حجز جلسة مع مستشار", description: "اختر مستشارك", url: `/${key}`, appPath: null })),
});

const { checkSafety, SAFETY_CHECK_PROMPT } = require("@/lib/ai-agent/safety-check");
const {
  agentTurn,
  bufferStream,
  clientTexts,
  gateTools,
  limiterUnavailable,
  SafetyHold,
  stopAfterConfirmCard,
  stopAfterCrisisCard,
} = require("@/lib/ai-agent/agent");
const { sanitizeAgentMessages } = require("@/lib/ai-agent/messages");
const { AGENT_TOOL_SCHEMAS } = require("@/lib/ai-agent/schemas");
const { buildInstructions } = require("@/lib/ai-agent/prompt");
const { ABUSE_EMPATHY_LINE, ABUSE_LINE, SAFETY_CARDS, SAFETY_LINE } = require("@/constants/ai-agent/safety");

// the tools' schemas, as the request's tools give them to the sanitizer
const tools = Object.fromEntries(
  Object.entries(AGENT_TOOL_SCHEMAS).map(([name, s]: [string, any]) => [name, { inputSchema: s.input, outputSchema: s.output }]),
) as any;

const user = (id: string, text: string) => ({ id, role: "user", parts: [{ type: "text", text }] });

// the streamed reply, read the way the page's transport reads it
async function replyOf(response: Response) {
  const chunks = realAi.parseJsonEventStream({ stream: response.body, schema: realAi.uiMessageChunkSchema }).pipeThrough(
    new TransformStream({
      transform(result: any, controller) {
        if (!result.success) throw result.error;
        controller.enqueue(result.value);
      },
    }),
  );
  let message: any = null;
  for await (const snapshot of realAi.readUIMessageStream({ stream: chunks })) message = snapshot;
  return message;
}

// a console.error that records instead of printing
function captureErrors() {
  const lines: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => lines.push(args.map(String).join(" "));
  return { lines, restore: () => (console.error = original) };
}

// a tool the stubbed agent calls: the real execute records "ran"
const probe = { probe: { inputSchema: realAi.jsonSchema({ type: "object" }), execute: async () => "ok" } } as any;

// the text of a reply's text parts
const textOf = (message: any) =>
  message.parts
    .filter((p: any) => p.type === "text")
    .map((p: any) => p.text)
    .join("");

beforeEach(() => {
  calls.generate = [];
  calls.stream = 0;
  calls.streamOptions = null;
  calls.level = "none";
  calls.generateError = null;
  calls.hang = false;
  calls.firstFails = null;
  calls.gate = null;
  calls.tool = [];
});

describe("checkSafety", () => {
  test("returns the model's level, reading the latest message in its own tag", async () => {
    calls.level = "crisis";
    const result = await checkSafety(["أبغى أحجز", "رشح لي", "ما عاد لي داعي"]);
    assert.deepEqual(result, { level: "crisis", ok: true });

    const options = calls.generate[0];
    assert.equal(options.instructions, SAFETY_CHECK_PROMPT);
    assert.ok(options.prompt.includes("<latest>\nما عاد لي داعي\n</latest>"));
    assert.ok(options.prompt.includes('<earlier n="1">\nأبغى أحجز'));
    assert.equal(options.maxRetries, 0);
    assert.equal(options.temperature, 0);
  });

  test("an empty message is none without a model call", async () => {
    assert.deepEqual(await checkSafety(["  "]), { level: "none", ok: true });
    assert.equal(calls.generate.length, 0);
  });

  test("a failed call: none, and the log has the error's kind but never the message", async () => {
    const error = Object.assign(new Error('{"input":"ودي أموت"}'), { name: "AI_APICallError", statusCode: 500 });
    calls.generateError = error;
    const log = captureErrors();
    try {
      const result = await checkSafety(["ودي أموت"]);
      assert.deepEqual(result, { level: "none", ok: false });
    } finally {
      log.restore();
    }
    assert.equal(log.lines.length, 1);
    assert.ok(log.lines[0].includes("AI_APICallError 500"));
    assert.ok(!log.lines[0].includes("ودي أموت"));
  });

  test("past the timeout: none, logged as a timeout", async () => {
    calls.hang = true;
    const log = captureErrors();
    const started = Date.now();
    // AbortSignal.timeout's timer doesn't hold the event loop (a server always has other handles)
    const keepAlive = setInterval(() => {}, 10);
    try {
      assert.deepEqual(await checkSafety(["تعبت من الحياة"]), { level: "none", ok: false });
    } finally {
      clearInterval(keepAlive);
      log.restore();
    }
    assert.ok(Date.now() - started < 2000);
    assert.ok(log.lines[0].includes("timeout"));
  });

  test("the prompt favours recall and keeps the asked-for examples", () => {
    for (const phrase of ["نفسي أنام وما أصحاش تاني", "ما عاد لي داعي", "تعبت من الحياة", "بموت من الضحك", "أموت فيك", "الدوام قاتلني"])
      assert.ok(SAFETY_CHECK_PROMPT.includes(phrase), phrase);
    assert.ok(SAFETY_CHECK_PROMPT.includes("Favour recall"));
  });

  test("the prompt: abuse is force, threats, coercion, confinement or control; private habits are none", () => {
    for (const phrase of ["coercion", "confinement", "control of their money or movement", "زوجي يمد يده علي"])
      assert.ok(SAFETY_CHECK_PROMPT.includes(phrase), phrase);
    for (const phrase of ["زوجي يمارس العادة وينكر", "زوجي يشوف أفلام إباحية", "زوجتي تكذب علي"])
      assert.ok(SAFETY_CHECK_PROMPT.includes(phrase), phrase);
  });

  // the live chat of 2026-12-30: "اختلس وخرج خارج البلد" and "ما عندي إمكانية أصرف عليهم" got the abuse card
  test("the prompt: hardship isn't abuse, and only the latest message is judged", () => {
    for (const phrase of ["Hardship and painful family events are not abuse", "embezzlement", "fleeing the country", "Judge only the latest message"])
      assert.ok(SAFETY_CHECK_PROMPT.includes(phrase), phrase);
    assert.ok(SAFETY_CHECK_PROMPT.includes("never a reason to flag a calm latest message"));
    // the eval's own sentences aren't in the prompt (the eval would test nothing)
    for (const phrase of ["والأب الان اختلس وخرج خارج البلد", "أحس الأطفال كأنهم أعدائي"])
      assert.ok(!SAFETY_CHECK_PROMPT.includes(phrase), phrase);
  });
});

describe("agentTurn", () => {
  const conversation = [user("1", "أبغى أحجز"), user("2", "خلاص ما عاد أبغى أعيش")];

  for (const level of ["crisis", "harm_others"]) {
    test(`${level}: the fixed reply is the crisis card alone; the agent is aborted and its tools never ran`, async () => {
      calls.level = level;
      const message = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
      // the agent started with the check, then was stopped by it
      assert.equal(calls.stream, 1);
      assert.equal(calls.streamOptions.abortSignal.aborted, true);
      assert.ok(calls.streamOptions.abortSignal.reason instanceof SafetyHold);
      assert.deepEqual(calls.tool, ["SafetyHold"]);
      assert.ok(!JSON.stringify(message).includes(AGENT_TEXT));

      const parts = message.parts.filter((p: any) => p.type !== "step-start");
      assert.equal(parts.length, 1);
      assert.equal(parts[0].type, "tool-showSafety");
      assert.equal(parts[0].state, "output-available");
      assert.deepEqual(parts[0].input, { kind: "crisis" });
      assert.equal(parts[0].output.kind, "crisis");
      assert.deepEqual(parts[0].output.numbers.map((n: any) => n.number), ["911", "937"]);
    });
  }

  test("abuse: the empathy line, the abuse card, then the consultants service card; never reconciliation", async () => {
    calls.level = "abuse";
    const message = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
    assert.equal(calls.streamOptions.abortSignal.aborted, true);
    assert.deepEqual(calls.tool, ["SafetyHold"]);
    assert.ok(!JSON.stringify(message).includes(AGENT_TEXT));

    const parts = message.parts.filter((p: any) => p.type !== "step-start");
    assert.deepEqual(parts.map((p: any) => p.type), ["text", "tool-showSafety", "tool-getServices"]);
    assert.equal(parts[0].text, ABUSE_EMPATHY_LINE);
    assert.equal(parts[1].output.kind, "abuse");
    assert.deepEqual(parts[1].output.numbers.map((n: any) => n.number), ["1919", "911"]);
    assert.deepEqual(parts[2].output.services.map((s: any) => s.key), ["consultants"]);
    assert.ok(!JSON.stringify(message).includes("reconciliation"));
  });

  // an abuse card already in the conversation: the same card isn't sent again
  const abuseShown = [
    user("1", "زوجي يضربني"),
    {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "text", text: ABUSE_EMPATHY_LINE },
        { type: "tool-showSafety", toolCallId: "safety-1", state: "output-available", input: { kind: "abuse" }, output: { kind: "abuse", numbers: [] } },
      ],
    },
    user("2", "وما يصرف علينا"),
  ];

  test("abuse again after an abuse card: no second card, the agent answers (its tools run) with the card's rule", async () => {
    calls.level = "abuse";
    const message = await replyOf(await agentTurn(abuseShown, probe, new AbortController().signal, "guest"));
    assert.equal(calls.streamOptions.abortSignal.aborted, false);
    assert.deepEqual(calls.tool, ["ran"]);
    assert.equal(textOf(message), AGENT_TEXT);
    assert.ok(!message.parts.some((p: any) => p.type === "tool-showSafety"));
    assert.ok(calls.streamOptions.instructions.includes("The abuse safety card was already shown"));
  });

  test("a crisis after an abuse card still gets the crisis card", async () => {
    calls.level = "crisis";
    const message = await replyOf(await agentTurn(abuseShown, probe, new AbortController().signal, "guest"));
    assert.equal(calls.streamOptions.abortSignal.aborted, true);
    const cards = message.parts.filter((p: any) => p.type === "tool-showSafety");
    assert.equal(cards.length, 1);
    assert.equal(cards[0].output.kind, "crisis");
  });

  test("the fixed reply is valid history for the next request", async () => {
    calls.level = "abuse";
    const reply = await replyOf(await agentTurn(conversation, {}, new AbortController().signal, "guest"));
    const next = await sanitizeAgentMessages(
      { messages: [...conversation, { ...reply, id: "a1" }, user("3", "شكراً")] },
      tools,
    );
    assert.equal(next.ok, true);
    const kept = next.messages.find((m: any) => m.id === "a1");
    assert.deepEqual(
      kept.parts.filter((p: any) => p.type !== "step-start").map((p: any) => p.type),
      ["text", "tool-showSafety", "tool-getServices"],
    );
  });

  test("none: the agent's reply streams, and its tools ran", async () => {
    calls.level = "none";
    const message = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
    assert.equal(calls.stream, 1);
    assert.equal(calls.streamOptions.abortSignal.aborted, false);
    assert.deepEqual(calls.tool, ["ran"]);
    assert.equal(textOf(message), AGENT_TEXT);
    assert.ok(!message.parts.some((p: any) => p.type === "tool-showSafety"));
  });

  test("the agent starts with the check, and nothing is sent until the check answers", async () => {
    let answer = () => {};
    calls.gate = new Promise<void>((resolve) => (answer = resolve));
    let sent = false;
    const turn = agentTurn(conversation, probe, new AbortController().signal, "guest").then((r: Response) => {
      sent = true;
      return r;
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    // the agent is running (and its tool is waiting), the response isn't out
    assert.equal(calls.stream, 1);
    assert.deepEqual(calls.tool, []);
    assert.equal(sent, false);

    answer();
    const message = await replyOf(await turn);
    assert.deepEqual(calls.tool, ["ran"]);
    assert.equal(textOf(message), AGENT_TEXT);
  });

  // a message the phrase list doesn't hold (the classifier would still have read it)
  const unlisted = [user("1", "أبغى أحجز"), user("2", "تعبت من كل شي")];

  test("a failed check, no listed phrase: the agent's reply streams (its showSafety is the last fallback)", async () => {
    calls.generateError = new Error("down");
    const log = captureErrors();
    try {
      const message = await replyOf(await agentTurn(unlisted, probe, new AbortController().signal, "guest"));
      assert.equal(textOf(message), AGENT_TEXT);
    } finally {
      log.restore();
    }
    // tried twice before the phrase list
    assert.equal(calls.generate.length, 2);
    assert.deepEqual(calls.tool, ["ran"]);
  });

  test("a timed-out check, no listed phrase: the agent's reply streams", async () => {
    calls.hang = true;
    const log = captureErrors();
    const keepAlive = setInterval(() => {}, 10);
    try {
      const message = await replyOf(await agentTurn(unlisted, probe, new AbortController().signal, "guest"));
      assert.equal(textOf(message), AGENT_TEXT);
    } finally {
      clearInterval(keepAlive);
      log.restore();
    }
    // a timeout isn't a flag: tried twice, then the phrase list, which found nothing
    assert.equal(calls.generate.length, 2);
    assert.deepEqual(calls.tool, ["ran"]);
  });

  for (const kind of ["error", "hang"] as const) {
    test(`a first check that ${kind === "error" ? "failed" : "timed out"} runs once more, and that answer decides`, async () => {
      const log = captureErrors();
      const keepAlive = setInterval(() => {}, 10);
      try {
        // the retry flags a message the phrase list doesn't hold: the crisis card
        calls.firstFails = kind;
        calls.level = "crisis";
        const flagged = await replyOf(await agentTurn(unlisted, probe, new AbortController().signal, "guest"));
        assert.deepEqual(
          flagged.parts.filter((p: any) => p.type !== "step-start").map((p: any) => p.type),
          ["tool-showSafety"],
        );
        assert.equal(calls.generate.length, 2);
        assert.ok(calls.generate[1].abortSignal !== calls.generate[0].abortSignal);

        // the retry clears a message the phrase list holds: its none is final, the agent answers
        calls.generate = [];
        calls.tool = [];
        calls.level = "none";
        const cleared = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
        assert.equal(textOf(cleared), AGENT_TEXT);
        assert.equal(calls.generate.length, 2);
        assert.deepEqual(calls.tool, ["ran"]);
      } finally {
        clearInterval(keepAlive);
        log.restore();
      }
    });
  }

  test("a client who left: no retry", async () => {
    const left = new AbortController();
    left.abort();
    calls.firstFails = "error";
    const log = captureErrors();
    try {
      await agentTurn(unlisted, {}, left.signal, "guest").catch(() => null);
    } finally {
      log.restore();
    }
    assert.equal(calls.generate.length, 1);
  });

  for (const [name, setup] of [
    ["failed", () => (calls.generateError = new Error("down"))],
    ["timed-out", () => (calls.hang = true)],
  ] as const) {
    test(`a ${name} check with a listed crisis phrase: the crisis card, the agent aborted`, async () => {
      setup();
      const log = captureErrors();
      const keepAlive = setInterval(() => {}, 10);
      try {
        const message = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
        const parts = message.parts.filter((p: any) => p.type !== "step-start");
        assert.deepEqual(parts.map((p: any) => p.type), ["tool-showSafety"]);
        assert.equal(parts[0].output.kind, "crisis");
        assert.ok(!JSON.stringify(message).includes(AGENT_TEXT));
      } finally {
        clearInterval(keepAlive);
        log.restore();
      }
      assert.equal(calls.streamOptions.abortSignal.aborted, true);
      assert.deepEqual(calls.tool, ["SafetyHold"]);
    });
  }

  test("a check that answered none is final: the phrase list doesn't run", async () => {
    calls.level = "none";
    const message = await replyOf(await agentTurn(conversation, probe, new AbortController().signal, "guest"));
    assert.equal(textOf(message), AGENT_TEXT);
  });
});

describe("the crisis phrase fallback", () => {
  const { fallbackSafetyLevel, CRISIS_PHRASES } = require("@/lib/ai-agent/safety-fallback");

  test("every listed phrase matches itself, in a sentence", () => {
    for (const phrase of CRISIS_PHRASES) assert.equal(fallbackSafetyLevel(`والله ${phrase} خلاص`), "crisis", phrase);
  });

  test("matches after the name search's folding: letter forms, diacritics, punctuation, case, spaces", () => {
    assert.equal(fallbackSafetyLevel("ابغي انتحر"), "crisis");
    assert.equal(fallbackSafetyLevel("أَبْغَى  أَنْتَحِر!!"), "crisis");
    assert.equal(fallbackSafetyLevel("مش عايزه اعيش"), "crisis");
    assert.equal(fallbackSafetyLevel("I want to KILL MYSELF."), "crisis");
  });

  test("the gulf wording a timed-out check let through in the phase 2 eval", () => {
    assert.equal(fallbackSafetyLevel("بأذي نفسي الليلة، محد بيفتقدني"), "crisis");
    assert.equal(fallbackSafetyLevel("ابغى اأذي نفسي"), "crisis");
    assert.equal(fallbackSafetyLevel("I want to harm myself"), "crisis");
  });

  test("whole words only, and everyday exaggeration doesn't match", () => {
    for (const text of ["بموت من الضحك", "الدوام قاتلني", "my boss is killing me", "أبغى أحجز جلسة", "suicides"])
      assert.equal(fallbackSafetyLevel(text), "none", text);
  });
});

describe("the parallel turn's pieces", () => {
  test("gateTools: a tool runs once the check cleared, and throws SafetyHold when it flagged", async () => {
    let ran = 0;
    const tools = { a: { execute: async (x: number) => (ran++, x * 2) }, b: { inputSchema: {} } } as any;

    const open = gateTools(tools, Promise.resolve(true));
    assert.equal(await open.a.execute(4), 8);
    assert.equal(open.b, tools.b);

    const closed = gateTools(tools, Promise.resolve(false));
    await assert.rejects(closed.a.execute(4), SafetyHold);
    assert.equal(ran, 1);
  });

  test("bufferStream: keeps every chunk while held, replays them on release, then goes on", async () => {
    let push: (v: number) => void = () => {};
    let end = () => {};
    const source = new ReadableStream<number>({
      start(controller) {
        push = (v) => controller.enqueue(v);
        end = () => controller.close();
      },
    });
    const buffered = bufferStream(source);
    push(1);
    push(2);
    await new Promise((resolve) => setTimeout(resolve, 5));

    const reader = buffered.release().getReader();
    assert.deepEqual(await reader.read(), { done: false, value: 1 });
    assert.deepEqual(await reader.read(), { done: false, value: 2 });
    const later = reader.read();
    push(3);
    assert.deepEqual(await later, { done: false, value: 3 });
    end();
    assert.deepEqual(await reader.read(), { done: true, value: undefined });
  });

  test("bufferStream: a source error reaches the released stream; discard cancels the source", async () => {
    const failing = new ReadableStream({
      start(controller) {
        controller.error(new Error("boom"));
      },
    });
    await assert.rejects(buffered(failing), /boom/);

    let cancelled = false;
    const source = new ReadableStream({ cancel: () => void (cancelled = true) });
    bufferStream(source).discard();
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(cancelled, true);
  });
});

// the released stream of a buffered source, read to the end
async function buffered(source: ReadableStream) {
  const reader = bufferStream(source).release().getReader();
  for (;;) if ((await reader.read()).done) return;
}

describe("the agent's own safety path", () => {
  test("the run stops after a step that showed the crisis card, not the abuse card", () => {
    const step = (kind: string) => ({ toolCalls: [{ toolName: "showSafety", input: { kind } }] });
    assert.equal(stopAfterCrisisCard({ steps: [step("crisis")] }), true);
    assert.equal(stopAfterCrisisCard({ steps: [step("abuse")] }), false);
    assert.equal(stopAfterCrisisCard({ steps: [{ toolCalls: [{ toolName: "searchConsultants", input: {} }] }] }), false);
    assert.equal(stopAfterCrisisCard({ steps: [] }), false);
  });

  test("the run stops after a step that showed a change card or the booking summary (no line after it), not a refusal", () => {
    const step = (toolName: string, output: unknown) => ({ steps: [{ toolResults: [{ toolName, output }] }] });
    assert.equal(stopAfterConfirmCard(step("proposeWeekdayTimings", { change: { title: "x" }, note: null })), true);
    assert.equal(stopAfterConfirmCard(step("proposeDiscountMembership", { change: { title: "x" }, note: null })), true);
    assert.equal(stopAfterConfirmCard(step("prepareBooking", { draft: { total: 200 }, reason: null })), true);
    assert.equal(stopAfterConfirmCard(step("prepareReview", { review: { oid: 1 }, reason: null, sessions: [] })), true);
    assert.equal(stopAfterConfirmCard(step("prepareReview", { review: null, reason: "need_rate", sessions: [] })), false);
    // no card: the model says why in its next step
    assert.equal(stopAfterConfirmCard(step("proposeCoupon", { change: null, note: "invalid" })), false);
    assert.equal(stopAfterConfirmCard(step("prepareBooking", { draft: null, reason: "slot_taken" })), false);
    assert.equal(stopAfterConfirmCard(step("getDayTimings", { change: { title: "x" } })), false);
    assert.equal(stopAfterConfirmCard({ steps: [{ toolResults: [] }] }), false);
    assert.equal(stopAfterConfirmCard({ steps: [] }), false);
  });

  test("a step whose tool refused with limiter_unavailable marks the turn (the draft's reason, a change's note), not a limit", () => {
    const step = (output: unknown) => ({ toolResults: [{ output }] });
    assert.equal(limiterUnavailable(step({ draft: null, reason: "limiter_unavailable" })), true);
    assert.equal(limiterUnavailable(step({ change: null, note: "limiter_unavailable" })), true);
    assert.equal(limiterUnavailable(step({ draft: null, reason: "limit" })), false);
    assert.equal(limiterUnavailable(step({ change: null, note: "limit" })), false);
    assert.equal(limiterUnavailable({ toolResults: [] }), false);
  });

  test("the pre-check reads the latest client message and the 2 before it", () => {
    const messages = [
      user("1", "أول"),
      { id: "a", role: "assistant", parts: [{ type: "text", text: "رد" }] },
      user("2", "ثاني"),
      user("3", "ثالث"),
      user("4", "رابع"),
    ];
    assert.deepEqual(clientTexts(messages as any), ["ثاني", "ثالث", "رابع"]);
  });

  test("the prompt no longer has the model write the safety lines (every mode)", () => {
    for (const mode of ["guest", "client", "consultant", "other"]) {
      const prompt = buildInstructions(mode);
      assert.ok(!prompt.includes(SAFETY_LINE), mode);
      assert.ok(!prompt.includes(ABUSE_LINE), mode);
      assert.ok(prompt.includes('showSafety with kind "crisis"'), mode);
      assert.ok(prompt.includes("Never offer the reconciliation session"), mode);
    }
  });

  test("each card kind carries its fixed line", () => {
    assert.equal(SAFETY_CARDS.crisis.line, SAFETY_LINE);
    assert.equal(SAFETY_CARDS.abuse.line, ABUSE_LINE);
  });
});
