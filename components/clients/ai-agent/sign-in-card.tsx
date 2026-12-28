"use client";
// components
import { useAgentSession } from "@/components/clients/ai-agent/agent-session";

// constants
import { SIGN_IN_CARD } from "@/constants/ai-agent/copy";

// types
import type { AgentSignIn } from "@/types/ai-agent";

// icons
import { LogIn } from "lucide-react";

// props
interface Props {
  signIn: AgentSignIn;
}

// the sign-in card (showSignIn): login or a new account, each coming back to the agent. the
// conversation is kept in the tab first, so the chat picks up where it was. once signed in (a
// restored conversation) the card shows nothing
export function SignInCard({ signIn }: Props) {
  const { signedIn, saveForSignIn } = useAgentSession();
  if (signedIn) return null;

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-50">
          <LogIn className="size-4 text-slate-600" strokeWidth={1.5} />
        </span>
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-800">{SIGN_IN_CARD.title[signIn.reason]}</h3>
          {signIn.reason !== "limit" && <p className="text-xs text-slate-500">{SIGN_IN_CARD.line}</p>}
        </div>
      </div>

      {/* plain links: full page loads, the conversation kept first */}
      <div className="flex gap-2">
        <a
          href={signIn.loginUrl}
          onClick={saveForSignIn}
          className="flex h-10 flex-1 items-center justify-center rounded-full bg-slate-900 text-sm font-medium text-white transition-colors hover:bg-slate-800"
        >
          {SIGN_IN_CARD.login}
        </a>
        <a
          href={signIn.registerUrl}
          onClick={saveForSignIn}
          className="flex h-10 flex-1 items-center justify-center rounded-full bg-white text-sm text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
        >
          {SIGN_IN_CARD.register}
        </a>
      </div>
    </div>
  );
}
