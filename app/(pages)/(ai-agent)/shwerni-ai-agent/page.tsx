// React & Next
import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

// components
import { AgentChat } from "@/components/clients/ai-agent/agent-chat";
import { AgentVisitMark } from "@/components/clients/ai-agent/agent-visit-mark";

// prisma data
import { hasAgentConsent } from "@/data/ai-agent/conversations";

// lib
import { sessionUser } from "@/lib/auth/guards";
import { agentModeOf } from "@/lib/ai-agent/client";
import { savedModeOf } from "@/lib/ai-agent/conversation";
import { hasAgentAccess } from "@/lib/ai-agent/preview";

// constants
import { defaultMetaApi } from "@/constants";
import { AGENT_TITLE } from "@/constants/ai-agent/copy";
import { AI_AGENT_PUBLIC } from "@/constants/ai-agent/launch";
import { AI_AGENT_TERMS_VERSION, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// the title and description once public (AI_AGENT_PUBLIC); the title template adds "| شاورني"
const title = AGENT_TITLE;
const fullTitle = `${title} | شاورني`;
const description =
  "قل لمساعد شاورني وش تحتاج، ويرشّح لك المستشار المناسب، ويشيّك على المواعيد المتاحة، ويجهّز لك الحجز والدفع في دقيقة.";

// never indexed and not in the sitemap. before the launch it's a hidden preview with no title: the
// static shell is sent before the gate runs, so a title would show the page exists; the chat sets it
// once unlocked (AgentChat)
export const metadata: Metadata = {
  ...(AI_AGENT_PUBLIC
    ? {
        title,
        description,
        openGraph: { ...defaultMetaApi.openGraph, title: fullTitle, description },
        twitter: { ...defaultMetaApi.twitter, title: fullTitle, description },
      }
    : {}),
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
    <>
      {/* opened: the home page's promo never shows again on this device */}
      <AgentVisitMark />
      <Suspense fallback={null}>
        <PreviewGate searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// ?preview=<key> goes to the unlock route (it checks the key and sets the cookie); before the launch
// (AI_AGENT_PUBLIC) the page doesn't exist without a valid preview cookie
async function PreviewGate({ searchParams }: Props) {
  const { preview } = await searchParams;
  if (typeof preview === "string" && preview.length > 0)
    redirect(`/shwerni-ai-agent/unlock?preview=${encodeURIComponent(preview)}`);

  const store = await cookies();
  if (!hasAgentAccess(store.get(PREVIEW_COOKIE)?.value)) notFound();

  // signed in or not (the sign-in card) and the mode (the empty state), from the session the same way
  // the chat endpoint decides them; the endpoint still reads the session itself on every message
  const user = await sessionUser();
  const mode = await agentModeOf(user);

  // a signed-in client or consultant: the saved chats, and whether this terms version is accepted
  // (a failed read shows the consent again; accepting twice is a no-op)
  const chats =
    user && savedModeOf(mode)
      ? { consent: await hasAgentConsent(user.id, AI_AGENT_TERMS_VERSION).catch(() => false) }
      : null;

  return <AgentChat signedIn={!!user} mode={mode} chats={chats} />;
}
