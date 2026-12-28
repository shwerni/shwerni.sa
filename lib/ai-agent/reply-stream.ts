import "server-only";

// shwerni ai agent: wrappers around a reply stream.
// - withFinishedMessage hands over the finished message (the saved chats keep it). the chunks pass
//   through untouched; once the stream ends, the message is rebuilt from them the way the page
//   builds it, and given to onDone before the response closes. a stream the client stopped never
//   finishes, so nothing is handed over; a failure to rebuild or to save is logged and never reaches
//   the client
// - withFallback: a failed model call (an error part, a thrown read, the run's own timeout) never
//   reaches the page as an error: what was open is closed and the unavailable line and the support
//   card follow
// - meterReply marks the first visible part and the end on the request's meter (the usage log)

// packages
import { readUIMessageStream, type UIMessageChunk } from "ai";

// lib
import { fixedChunks, UNAVAILABLE_PARTS } from "@/lib/ai-agent/limit-response";
import { endMeter, errorLineOf, type TurnMeter } from "@/lib/ai-agent/usage";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * the stream, with any failure replaced by the unavailable reply
 * @param source the agent's ui message stream
 * @param options onFailure gets what failed (once); timedOut tells an abort part from the run's own
 * timeout (a failure) from the client leaving (passed through)
 */
export function withFallback(
  source: ReadableStream<UIMessageChunk>,
  options: { onFailure: (error: unknown) => void; timedOut: () => boolean },
): ReadableStream<UIMessageChunk> {
  const reader = source.getReader();
  let started = false;
  let stepOpen = false;
  let replaced = false;
  const openText = new Set<string>();
  const openTools = new Set<string>();

  // close what is open, then the fixed reply and the end
  const replace = (controller: ReadableStreamDefaultController<UIMessageChunk>, error: unknown) => {
    replaced = true;
    options.onFailure(error);
    if (!started) controller.enqueue({ type: "start" });
    for (const id of openText) controller.enqueue({ type: "text-end", id });
    for (const toolCallId of openTools) controller.enqueue({ type: "tool-output-error", toolCallId, errorText: "server_error" });
    if (!stepOpen) controller.enqueue({ type: "start-step" });
    for (const chunk of fixedChunks(UNAVAILABLE_PARTS)) controller.enqueue(chunk);
    controller.enqueue({ type: "finish-step" });
    controller.enqueue({ type: "finish" });
  };

  return new ReadableStream<UIMessageChunk>({
    async pull(controller) {
      for (;;) {
        let result: ReadableStreamReadResult<UIMessageChunk>;
        try {
          result = await reader.read();
        } catch (error) {
          if (!replaced) replace(controller, error);
          controller.close();
          return;
        }
        if (result.done) return controller.close();
        // after the fixed reply, nothing more of the failed run
        if (replaced) continue;

        const chunk = result.value;
        if (chunk.type === "error" || (chunk.type === "abort" && options.timedOut())) {
          replace(controller, chunk.type === "error" ? new Error(chunk.errorText) : new Error("timeout"));
          return;
        }
        if (chunk.type === "start") started = true;
        else if (chunk.type === "start-step") stepOpen = true;
        else if (chunk.type === "finish-step") stepOpen = false;
        else if (chunk.type === "text-start") openText.add(chunk.id);
        else if (chunk.type === "text-end") openText.delete(chunk.id);
        else if (chunk.type === "tool-input-start" || chunk.type === "tool-input-available") openTools.add(chunk.toolCallId);
        else if (chunk.type === "tool-output-available" || chunk.type === "tool-output-error") openTools.delete(chunk.toolCallId);
        controller.enqueue(chunk);
        return;
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

// the parts the page shows (the first one is the time to first visible token)
const VISIBLE = new Set(["text-delta", "tool-input-start", "tool-input-available", "tool-output-available"]);

/**
 * the stream, unchanged, timed on the request's meter: the first visible part, and the end (or the
 * client leaving)
 * @param source the reply's ui message stream
 * @param meter the request's meter
 */
export function meterReply(source: ReadableStream<UIMessageChunk>, meter: TurnMeter): ReadableStream<UIMessageChunk> {
  const reader = source.getReader();
  return new ReadableStream<UIMessageChunk>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          endMeter(meter, false);
          return controller.close();
        }
        if (meter.firstVisibleMs === null && VISIBLE.has(value.type)) meter.firstVisibleMs = Date.now() - meter.startedAt;
        controller.enqueue(value);
      } catch (error) {
        endMeter(meter, false);
        controller.error(error);
      }
    },
    cancel: (reason) => {
      endMeter(meter, true);
      return reader.cancel(reason);
    },
  });
}

/**
 * the message a list of chunks builds, or null (no chunk, or one the reader refuses)
 * @param chunks the reply's chunks, in order
 */
export async function messageOfChunks(chunks: UIMessageChunk[]): Promise<AgentUIMessage | null> {
  if (chunks.length === 0) return null;
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  let message: AgentUIMessage | null = null;
  for await (const snapshot of readUIMessageStream<AgentUIMessage>({ stream, terminateOnError: true })) message = snapshot;
  return message;
}

/**
 * the stream, unchanged, with its finished message handed to onDone at its end
 * @param stream the reply's ui message stream
 * @param onDone gets the finished message (its errors are logged)
 */
export function withFinishedMessage(
  stream: ReadableStream<UIMessageChunk>,
  onDone: (message: AgentUIMessage) => Promise<void>,
): ReadableStream<UIMessageChunk> {
  const chunks: UIMessageChunk[] = [];
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        chunks.push(chunk);
        controller.enqueue(chunk);
      },
      async flush() {
        // a reply that ended with an error isn't kept
        if (chunks.some((c) => c.type === "error")) return;
        try {
          const message = await messageOfChunks(chunks);
          if (message) await onDone(message);
        } catch (error) {
          console.error(`[ai-agent] reply: ${errorLineOf(error)}`);
        }
      },
    }),
  );
}
