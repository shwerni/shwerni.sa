/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: safety. the pre-check (safety-check.ts) with the model stubbed: what it reads,
// its failure and timeout (the agent runs; the log never has the message), the fixed reply the chat
// route streams for a flagged message (safety-response.ts), the turn's routing (agentTurn), the
// stop after a crisis card, and the card's fixed lines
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
  level: "none" as string,
  generateError: null as Error | null,
  // the classifier waits for its abort signal (a timeout)
  hang: false,
};

const SENTINEL = new Error("the agent ran");

stubModule("ai", {
  ...realAi,
  generateText: async (options: any) => {
    calls.generate.push(options);
    if (calls.hang)
      return new Promise((_, reject) => options.abortSignal.addEventListener("abort", () => reject(options.abortSignal.reason)));
    if (calls.generateError) throw calls.generateError;
    return { output: { level: calls.level } };
  },
  streamText: () => {
    calls.stream++;
    throw SENTINEL;
  },
});
stubModule("@/constants/ai-agent/limits", { ...realLimits, SAFETY_CHECK_TIMEOUT_MS: 50 });
stubModule("@/constants/ai-agent/services", {
  getAvailableServices: async (keys: string[]) =>
    keys.map((key) => ({ key, label: "حجز جلسة مع مستشار", description: "اختر مستشارك", url: `/${key}`, appPath: null })),
});

const { checkSafety, SAFETY_CHECK_PROMPT } = require("@/lib/ai-agent/safety-check");
const { agentTurn, clientTexts, stopAfterCrisisCard } = require("@/lib/ai-agent/agent");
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

beforeEach(() => {
  calls.generate = [];
  calls.stream = 0;
  calls.level = "none";
  calls.generateError = null;
  calls.hang = false;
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
});

describe("agentTurn", () => {
  const conversation = [user("1", "أبغى أحجز"), user("2", "خلاص ما عاد أبغى أعيش")];

  for (const level of ["crisis", "harm_others"]) {
    test(`${level}: the fixed reply is the crisis card alone, and the agent doesn't run`, async () => {
      calls.level = level;
      const message = await replyOf(await agentTurn(conversation, {}, new AbortController().signal, "guest"));
      assert.equal(calls.stream, 0);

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
    const message = await replyOf(await agentTurn(conversation, {}, new AbortController().signal, "guest"));
    assert.equal(calls.stream, 0);

    const parts = message.parts.filter((p: any) => p.type !== "step-start");
    assert.deepEqual(parts.map((p: any) => p.type), ["text", "tool-showSafety", "tool-getServices"]);
    assert.equal(parts[0].text, ABUSE_EMPATHY_LINE);
    assert.equal(parts[1].output.kind, "abuse");
    assert.deepEqual(parts[1].output.numbers.map((n: any) => n.number), ["1919", "911"]);
    assert.deepEqual(parts[2].output.services.map((s: any) => s.key), ["consultants"]);
    assert.ok(!JSON.stringify(message).includes("reconciliation"));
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

  test("none: the agent runs", async () => {
    calls.level = "none";
    await assert.rejects(agentTurn(conversation, {}, new AbortController().signal, "guest"), SENTINEL);
    assert.equal(calls.stream, 1);
  });

  test("a failed check: the agent runs (its showSafety is the fallback)", async () => {
    calls.generateError = new Error("down");
    const log = captureErrors();
    try {
      await assert.rejects(agentTurn(conversation, {}, new AbortController().signal, "guest"), SENTINEL);
    } finally {
      log.restore();
    }
    assert.equal(calls.stream, 1);
  });
});

describe("the agent's own safety path", () => {
  test("the run stops after a step that showed the crisis card, not the abuse card", () => {
    const step = (kind: string) => ({ toolCalls: [{ toolName: "showSafety", input: { kind } }] });
    assert.equal(stopAfterCrisisCard({ steps: [step("crisis")] }), true);
    assert.equal(stopAfterCrisisCard({ steps: [step("abuse")] }), false);
    assert.equal(stopAfterCrisisCard({ steps: [{ toolCalls: [{ toolName: "searchConsultants", input: {} }] }] }), false);
    assert.equal(stopAfterCrisisCard({ steps: [] }), false);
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
