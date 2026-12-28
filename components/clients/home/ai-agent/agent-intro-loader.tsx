"use client";

// React & Next
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// lib
import { PROMO_DELAY_MS, promoAllowed, recordPromoShown, somethingOpen } from "@/lib/ai-agent/promo";

// the card's own chunk: downloaded only when it's about to show
const AgentIntroPromo = dynamic(
  () => import("@/components/clients/home/ai-agent/agent-intro-promo").then((m) => m.AgentIntroPromo),
  { ssr: false },
);

// while a dialog or the website chat is open, look again this often, for at most this long
const RETRY_MS = 2000;
const GIVE_UP_MS = 60000;

// the home page's first-visits promo for the ai agent (home only, AI_AGENT_PUBLIC): nothing on the
// first paint; PROMO_DELAY_MS after load it checks the visitor's rules (lib/ai-agent/promo.ts) and
// only then loads and shows the card. it waits while a dialog or the chat window is open
export function AgentIntroLoader() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (window.location.pathname !== "/") return;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    const attempt = () => {
      if (!promoAllowed()) return;
      if (somethingOpen()) {
        if (Date.now() - started < GIVE_UP_MS) timer = setTimeout(attempt, RETRY_MS);
        return;
      }
      // counted as shown only when it can be recorded
      if (recordPromoShown()) setShow(true);
    };

    const begin = () => {
      timer = setTimeout(attempt, PROMO_DELAY_MS);
    };
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });

    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", begin);
    };
  }, []);

  if (!show) return null;
  return <AgentIntroPromo onDone={() => setShow(false)} />;
}
