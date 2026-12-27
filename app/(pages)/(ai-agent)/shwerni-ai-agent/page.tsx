// React & Next
import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

// components
import { AgentChat } from "@/components/clients/ai-agent/agent-chat";

// lib
import { sessionUser } from "@/lib/auth/guards";
import { agentModeOf } from "@/lib/ai-agent/client";
import { hasPreviewAccess } from "@/lib/ai-agent/preview";

// constants
import { PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// hidden preview: never indexed, not in the sitemap, not linked anywhere. no title here: the static
// shell is sent before the gate runs, so a title would show the page exists; the chat sets it once
// unlocked (AgentChat)
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

// props
interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// the gate reads the request (cookie, ?preview), so it renders inside suspense (cacheComponents)
export default function ShwerniAiAgentPage({ searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <PreviewGate searchParams={searchParams} />
    </Suspense>
  );
}

// ?preview=<key> goes to the unlock route (it checks the key and sets the cookie); without a valid
// preview cookie the page doesn't exist
async function PreviewGate({ searchParams }: Props) {
  const { preview } = await searchParams;
  if (typeof preview === "string" && preview.length > 0)
    redirect(`/shwerni-ai-agent/unlock?preview=${encodeURIComponent(preview)}`);

  const store = await cookies();
  if (!hasPreviewAccess(store.get(PREVIEW_COOKIE)?.value)) notFound();

  // signed in or not (the sign-in card) and the mode (the empty state), from the session the same way
  // the chat endpoint decides them; the endpoint still reads the session itself on every message
  const user = await sessionUser();
  const mode = await agentModeOf(user);

  return <AgentChat signedIn={!!user} mode={mode} />;
}
