// React & Next
import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

// components
import { AgentChat } from "@/components/clients/ai-agent/agent-chat";

// lib
import { userServer } from "@/lib/auth/server";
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

  // signed in or not, for the sign-in card only (the chat endpoint reads the session itself)
  const user = await userServer();

  return <AgentChat signedIn={!!user?.id} />;
}
