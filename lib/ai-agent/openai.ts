import "server-only";

// shwerni ai agent: its own openai key. the agent, its safety pre-check and the eval runner (the
// agent and the judge) use AI_AGENT_OPENAI_API_KEY, so their spend and limits stay apart from the
// site's other ai features (AiBot, review moderation, profile approval: lib/api/ai, OPENAI_API_KEY,
// unchanged). without it, the shared key, with one warning per process

// packages
import { createOpenAI, type OpenAIProvider } from "@ai-sdk/openai";

let provider: OpenAIProvider | null = null;

/**
 * the agent's openai provider (made once)
 */
export function agentOpenAI(): OpenAIProvider {
  if (provider) return provider;
  const own = process.env.AI_AGENT_OPENAI_API_KEY;
  if (!own) console.warn("[ai-agent] AI_AGENT_OPENAI_API_KEY is not set: using OPENAI_API_KEY");
  provider = createOpenAI({ apiKey: own || process.env.OPENAI_API_KEY });
  return provider;
}
