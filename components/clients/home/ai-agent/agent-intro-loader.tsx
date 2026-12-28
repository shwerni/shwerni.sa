"use client";

// React & Next
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// lib
import {
  PROMO_DELAY_MS,
  chatOpen,
  openDialogs,
  promoChecks,
  promoDebug,
  recordPromoShown,
} from "@/lib/ai-agent/promo";

// the card's own chunk: downloaded only when it's about to show
const AgentIntroPromo = dynamic(
  () => import("@/components/clients/home/ai-agent/agent-intro-promo").then((m) => m.AgentIntroPromo),
  { ssr: false },
);

// while a dialog or the website chat is open, look again this often, for at most this long
const RETRY_MS = 2000;
const GIVE_UP_MS = 60000;

// props
interface Props {
  // AI_AGENT_PUBLIC (passed in so ?promo_debug=1 can say it's off)
  enabled: boolean;
}

// the home page's first-visits promo for the ai agent (home only, AI_AGENT_PUBLIC): nothing on the
// first paint; PROMO_DELAY_MS after hydration (not the load event: on the live site it waits for
// the tracking tags, 3-7s) it checks the visitor's rules (lib/ai-agent/promo.ts) and only then
// loads and shows the card. it waits while a dialog or the chat window is open on screen.
// ?promo_debug=1 logs each rule in order and the one that blocked it (temporary)
export function AgentIntroLoader({ enabled }: Props) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const debug = promoDebug();
    const started = performance.now();
    const log = (rule: string, ok: boolean, detail?: string) => {
      if (!debug) return;
      const at = `+${Math.round(performance.now() - started)}ms`;
      console.info(`[promo] ${ok ? "ok     " : "BLOCKED"} ${rule}${detail ? ` (${detail})` : ""} ${at}`);
    };

    log("AI_AGENT_PUBLIC", enabled);
    if (!enabled) return;
    const path = window.location.pathname;
    log("home page", path === "/", path);
    if (path !== "/") return;

    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      log("delay timer fired", true, `${PROMO_DELAY_MS}ms after hydration`);
      for (const check of promoChecks()) {
        log(check.rule, check.ok, check.detail);
        if (!check.ok) return;
      }
      const chat = chatOpen();
      log("chat window closed", !chat);
      const dialogs = chat ? [] : openDialogs();
      if (!chat) log("no dialog open", dialogs.length === 0, dialogs.join(", ") || undefined);
      if (chat || dialogs.length > 0) {
        const waited = performance.now() - started;
        if (waited < GIVE_UP_MS) {
          log("waiting", true, `again in ${RETRY_MS}ms`);
          timer = setTimeout(attempt, RETRY_MS);
        } else log("gave up", false, `still open after ${GIVE_UP_MS}ms`);
        return;
      }
      // counted as shown only when it can be recorded
      const recorded = recordPromoShown();
      log("recorded as shown today", recorded);
      if (recorded) {
        log("showing", true);
        setShow(true);
      }
    };

    log("delay timer started", true, `${PROMO_DELAY_MS}ms`);
    timer = setTimeout(attempt, PROMO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled]);

  if (!show) return null;
  return <AgentIntroPromo onDone={() => setShow(false)} />;
}
