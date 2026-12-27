import "server-only";

// shwerni ai agent: a reply stream that also hands over its finished message (the saved chats keep
// it). the chunks pass through untouched; once the stream ends, the message is rebuilt from them the
// way the page builds it, and given to onDone before the response closes. a stream the client
// stopped never finishes, so nothing is handed over; a failure to rebuild or to save is logged and
// never reaches the client

// packages
import { readUIMessageStream, type UIMessageChunk } from "ai";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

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
          console.error("[ai-agent] reply", error);
        }
      },
    }),
  );
}
