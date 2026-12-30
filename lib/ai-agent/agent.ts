import "server-only";

// shwerni ai agent: one chat turn. the safety pre-check (safety-check.ts) and the agent start
// together; the agent's output is buffered and nothing is sent until the check answers, and every
// tool waits for it too, so nothing is read or written for a flagged message. a failed or timed-out
// check runs once more, then falls back to a code-only list of explicit crisis phrases
// (safety-fallback.ts). "none"
// releases the buffer and the stream goes on; a safety level aborts the agent,
// drops its output and sends the fixed safety reply (safety-response.ts), unless it's an abuse card
// the conversation already showed: then the agent answers (its known-so-far block says when to
// show the card again, chat-state.ts). the model reads the whole conversation within
// AI_AGENT_HISTORY_TOKENS (history.ts) and the conversation's state (chat-state.ts). the agent: openai
// through the ai sdk (the agent's own key, lib/ai-agent/openai.ts), the tools, at most
// MAX_TOOL_STEPS steps, AI_AGENT_TIMEOUT_MS in all; the last step runs with toolChoice "none", so
// every request ends with text, and a step that shows the crisis card, a change card or the booking
// summary ends the run (no line after a card). the reply
// streams back as ui message parts (text and tool parts); a failed or timed-out model call ends
// with the unavailable line and the support card, never an error (reply-stream.ts withFallback).
// with a meter, the run's tokens, steps, tools and the check's retries go on it (the usage log)

// packages
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessageChunk,
} from "ai";

// constants
import {
  AI_AGENT_HISTORY_TOKENS,
  AI_AGENT_MODEL,
  AI_AGENT_SAFETY_MODEL,
  AI_AGENT_TEMPERATURE,
  AI_AGENT_TIMEOUT_MS,
  MAX_OUTPUT_TOKENS,
  MAX_TOOL_STEPS,
  SAFETY_CHECK_CONTEXT_MESSAGES,
} from "@/constants/ai-agent/limits";
import { LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";

// lib
import { conversationState, knownBlock, repeatedSafety } from "@/lib/ai-agent/chat-state";
import { fitHistory } from "@/lib/ai-agent/history";
import { agentOpenAI } from "@/lib/ai-agent/openai";
import { buildInstructions } from "@/lib/ai-agent/prompt";
import { checkSafety, type SafetyUsage } from "@/lib/ai-agent/safety-check";
import { fallbackSafetyLevel } from "@/lib/ai-agent/safety-fallback";
import { meterReply, withFallback, withFinishedMessage } from "@/lib/ai-agent/reply-stream";
import { safetyStream } from "@/lib/ai-agent/safety-response";
import { addTokens, errorCodeOf, errorLineOf, type TurnMeter } from "@/lib/ai-agent/usage";
import { CHANGE_TOOLS } from "@/lib/ai-agent/schemas";

// types
import type { AgentMode } from "@/lib/ai-agent/schemas";
import type { AgentTools } from "@/lib/ai-agent/tools";
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * per-step settings: the last allowed step (stepNumber counts from 0) can't call tools, so the run
 * ends with text. tools stay declared there, because the conversation has tool calls in it
 * @param options the step about to run
 */
export const prepareAgentStep = ({ stepNumber }: { stepNumber: number }) =>
  stepNumber >= MAX_TOOL_STEPS - 1 ? { toolChoice: "none" as const } : {};

/**
 * stop after a step that showed the crisis card: the card carries the fixed safety message, so no
 * further step writes text (the model used to write the line again after the tool result)
 */
export const stopAfterCrisisCard = ({ steps }: { steps: { toolCalls: { toolName: string; input: unknown }[] }[] }) =>
  steps
    .at(-1)
    ?.toolCalls.some((c) => c.toolName === "showSafety" && (c.input as { kind?: string } | undefined)?.kind === "crisis") ??
  false;

/**
 * stop after a step that showed a card with its own confirm: a change card (a pending change), the
 * booking summary (a draft) or the review card. the card holds its instruction next to its
 * buttons, so no further step writes text: the model kept writing a line asking to confirm it, or
 * one saying it was done,
 * and that line stays stale once the card is confirmed. one tool runs per step, so the reply ends
 * on that card (a second change is the consultant's next message)
 */
export const stopAfterConfirmCard = ({ steps }: { steps: { toolResults: { toolName: string; output: unknown }[] }[] }) =>
  steps.at(-1)?.toolResults.some((r) => {
    const output = r.output as { change?: unknown; draft?: unknown; review?: unknown } | undefined;
    if ((CHANGE_TOOLS as readonly string[]).includes(r.toolName)) return !!output?.change;
    if (r.toolName === "prepareReview") return !!output?.review;
    return r.toolName === "prepareBooking" && !!output?.draft;
  }) ?? false;

/**
 * a step whose tool refused because a money limit's counter couldn't answer (the draft cap's
 * reason, a change card's note)
 * @param step the finished step
 */
export const limiterUnavailable = (step: { toolResults: { output: unknown }[] }) =>
  step.toolResults.some((r) => {
    const output = r.output as { reason?: unknown; note?: unknown } | undefined;
    return output?.reason === LIMITER_UNAVAILABLE || output?.note === LIMITER_UNAVAILABLE;
  });

// the client's latest message and the ones before it, for the safety pre-check (oldest first)
export const clientTexts = (messages: AgentUIMessage[]): string[] =>
  messages
    .filter((m) => m.role === "user")
    .slice(-(SAFETY_CHECK_CONTEXT_MESSAGES + 1))
    .map((m) =>
      m.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join(" ")
        .trim(),
    );

// a tool that runs only once the check cleared the message (a flagged one never reaches the database)
export class SafetyHold extends Error {
  constructor() {
    super("the safety check flagged the message");
    this.name = "SafetyHold";
  }
}

/**
 * the tools, each waiting for the safety check before it runs
 * @param tools the request's tools
 * @param cleared true when the check let the message through
 */
export function gateTools(tools: AgentTools, cleared: Promise<boolean>): AgentTools {
  return Object.fromEntries(
    Object.entries(tools).map(([name, t]) => {
      const run = (t as { execute?: (...args: unknown[]) => unknown }).execute;
      if (!run) return [name, t];
      const execute = async (...args: unknown[]) => {
        if (!(await cleared)) throw new SafetyHold();
        return run(...args);
      };
      return [name, { ...t, execute }];
    }),
  ) as AgentTools;
}

/**
 * a stream read to the end right away into memory (the agent keeps going while nothing is sent);
 * release() replays what came and goes on, discard() stops reading
 * @param source the agent's ui message stream
 */
export function bufferStream<T>(source: ReadableStream<T>) {
  const reader = source.getReader();
  const chunks: T[] = [];
  let finished = false;
  let failure: unknown = null;
  // set by the reader below while it waits (the cast keeps ts from narrowing it to null)
  let wake = null as (() => void) | null;

  void (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        wake?.();
      }
    } catch (error) {
      failure = error;
    } finally {
      finished = true;
      wake?.();
    }
  })();

  return {
    release: (): ReadableStream<T> =>
      new ReadableStream<T>({
        async pull(controller) {
          while (chunks.length === 0 && !finished)
            await new Promise<void>((resolve) => {
              wake = () => {
                wake = null;
                resolve();
              };
            });
          if (chunks.length > 0) controller.enqueue(chunks.shift() as T);
          else if (failure) controller.error(failure);
          else controller.close();
        },
        cancel: (reason) => reader.cancel(reason),
      }),
    discard: () => {
      void reader.cancel().catch(() => {});
    },
  };
}

/**
 * one chat turn, as the chat route runs it: the safety pre-check and the agent together. nothing is
 * sent until the check answers; a flagged message gets the fixed safety reply and the agent is
 * aborted (its tools never ran). when the check fails or times out it runs once more; when that
 * fails too, the crisis phrase list decides the same way. otherwise the agent's reply
 * @param messages the conversation (sanitizeAgentMessages), ending with the client's message
 * @param tools the request's tools, its mode's only (toolsForMode)
 * @param abortSignal the request's signal
 * @param mode the request's mode, from the session (lib/ai-agent/client.ts)
 * @param options onReply: a saved chat's hook, the finished reply (the agent's or the fixed safety
 * reply) and whether the safety check fired, once the stream ends. meter: the request's usage meter
 * (the route writes the usage log from it; the eval passes none)
 */
export async function agentTurn(
  messages: AgentUIMessage[],
  tools: AgentTools,
  abortSignal: AbortSignal,
  mode: AgentMode,
  options: AgentTurnOptions = {},
): Promise<Response> {
  const { onReply, meter } = options;
  const finish = (stream: ReadableStream<UIMessageChunk>, flagged: boolean) => {
    const kept = onReply ? withFinishedMessage(stream, (message) => onReply(message, flagged)) : stream;
    return meter ? meterReply(kept, meter) : kept;
  };
  const texts = clientTexts(messages);
  // what the conversation settled (the model's known-so-far block, and the cards already shown)
  const state = conversationState(messages);

  // each check call's tokens, and whether it timed out
  const onSafety = meter
    ? ({ usage, timedOut }: SafetyUsage) => {
        meter.safety.model = AI_AGENT_SAFETY_MODEL;
        addTokens(meter.safety, usage);
        if (timedOut) meter.safety.timedOut = true;
      }
    : undefined;
  // the check's level; a timed-out or failed check runs once more (its own timeout), and only when
  // that one fails too the code-only phrase list decides. a timeout alone is never a flag
  const check = checkSafety(texts, abortSignal, onSafety)
    .then((first) => {
      if (first.ok || abortSignal.aborted) return first;
      if (meter) meter.safety.retried = true;
      return checkSafety(texts, abortSignal, onSafety);
    })
    .then(({ level, ok }) => {
      const final = ok ? level : fallbackSafetyLevel(texts.at(-1) ?? "");
      // an abuse card the conversation already showed: the agent answers instead
      const repeated = repeatedSafety(final, state);
      if (meter) {
        meter.safety.level = final;
        meter.safety.fallback = !ok;
        meter.safety.repeated = repeated;
      }
      return { level: final, repeated };
    });
  const cleared = check.then(({ level, repeated }) => level === "none" || repeated);

  // the agent starts now; its own signal also ends it when the check flags the message, and after
  // AI_AGENT_TIMEOUT_MS
  const stop = new AbortController();
  const timeout = AbortSignal.timeout(AI_AGENT_TIMEOUT_MS);
  const agent = bufferStream(
    await agentStream(messages, gateTools(tools, cleared), AbortSignal.any([abortSignal, stop.signal, timeout]), mode, {
      meter,
      timeout,
      known: knownBlock(state, mode),
    }),
  );

  const { level, repeated } = await check;
  if (level !== "none" && !repeated) {
    stop.abort(new SafetyHold());
    agent.discard();
    return createUIMessageStreamResponse({ stream: finish(await safetyStream(level), true) });
  }
  const reply = withFallback(agent.release(), {
    onFailure: (error) => {
      if (meter && !meter.errorCode) meter.errorCode = errorCodeOf(error, timeout.aborted);
    },
    timedOut: () => timeout.aborted,
  });
  return createUIMessageStreamResponse({ stream: finish(reply, false) });
}

export type AgentTurnOptions = {
  onReply?: (message: AgentUIMessage, flagged: boolean) => Promise<void>;
  meter?: TurnMeter;
};

/**
 * the agent's reply to a sanitized conversation, as a ui message stream
 * @param messages the conversation (sanitizeAgentMessages), ending with the client's message
 * @param tools the request's tools, its mode's only (toolsForMode)
 * @param abortSignal the request's signal (the client's stop button), joined with the safety stop
 * and the run's timeout
 * @param mode the request's mode: its instructions (prompt.ts)
 * @param watch the request's meter (each step's tokens and tools, an error's code), the run's
 * timeout signal (to tell a timeout from another failure), and the known-so-far block
 */
async function agentStream(
  messages: AgentUIMessage[],
  tools: AgentTools,
  abortSignal: AbortSignal,
  mode: AgentMode,
  { meter, timeout, known = null }: { meter?: TurnMeter; timeout?: AbortSignal; known?: string | null } = {},
) {
  // the whole conversation, within the history's token budget
  const modelMessages = fitHistory(
    await convertToModelMessages(messages, {
      tools,
      ignoreIncompleteToolCalls: true,
    }),
    AI_AGENT_HISTORY_TOKENS,
  );
  if (meter) meter.agent.model = AI_AGENT_MODEL;

  const result = streamText({
    model: agentOpenAI()(AI_AGENT_MODEL),
    instructions: buildInstructions(mode, known),
    messages: modelMessages,
    tools,
    stopWhen: [isStepCount(MAX_TOOL_STEPS), stopAfterCrisisCard, stopAfterConfirmCard],
    prepareStep: prepareAgentStep,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: AI_AGENT_TEMPERATURE,
    // one tool call at a time: the model reads each result before the next call (no getAvailableTimes
    // with a made-up cid next to the search that finds it)
    providerOptions: { openai: { parallelToolCalls: false } },
    abortSignal,
    // the usage log: each finished step's tokens and tools; the run settles once it ended, was
    // aborted (the tokens so far) or failed
    onStepEnd: (step) => {
      if (!meter) return;
      meter.steps += 1;
      addTokens(meter.agent, step.usage);
      for (const call of step.toolCalls) meter.tools.push(call.toolName);
      // a money limit's counter that couldn't answer: the turn is an ERROR (a health problem)
      if (!meter.errorCode && limiterUnavailable(step)) meter.errorCode = LIMITER_UNAVAILABLE;
    },
    onEnd: () => meter?.settle(),
    onAbort: () => meter?.settle(),
    onError: ({ error }) => {
      // a run the safety check stopped isn't an error
      if (abortSignal.aborted && abortSignal.reason instanceof SafetyHold) return;
      // the code, status and name only: the provider's error carries the whole request
      console.error(`[ai-agent] run failed: ${errorLineOf(error, timeout?.aborted ?? false)}`);
      if (meter && !meter.errorCode) meter.errorCode = errorCodeOf(error, timeout?.aborted ?? false);
      meter?.settle();
    },
  });

  return toUIMessageStream<AgentTools, AgentUIMessage>({
    stream: result.stream,
    tools,
    // the client shows its own copy; no error details leave the server
    onError: () => "server_error",
  });
}
