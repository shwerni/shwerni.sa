"use client";

// React & Next
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";

// components
import { AgentMascot } from "@/components/clients/home/ai-agent/agent-mascot";

// lib
import {
  PROMO_ATTR,
  PROMO_EVENTS,
  chatOpen,
  pushPromoEvent,
  recordPromoClicked,
  recordPromoDismissed,
} from "@/lib/ai-agent/promo";

// styles
import styles from "@/components/clients/home/ai-agent/agent-intro-promo.module.css";

// icons
import { X } from "lucide-react";

// the agent's page
const AGENT_URL = "/shwerni-ai-agent";

// the exit animation's length (agent-intro-promo.module.css .leaving)
const LEAVE_MS = 250;

// props
interface Props {
  onDone: () => void;
}

// the home page's first-visits promo card (loaded by AgentIntroLoader once its rules allow it).
// non-blocking: no overlay, the page stays usable, focus isn't moved or trapped. desktop: a card in
// the bottom corner beside the website chat button; mobile: a short bottom sheet (40% of the
// screen at most). Escape, "لاحقًا" and × close it (a dismissal); the chat window opening hides it
// without counting
export function AgentIntroPromo({ onDone }: Props) {
  const titleId = useId();
  const textId = useId();
  const [leaving, setLeaving] = useState(false);
  // closing already (a second Escape or the chat check during the exit counts nothing)
  const closing = useRef(false);

  // close with the exit animation (none with reduced motion); once
  const close = useCallback(() => {
    if (closing.current) return false;
    closing.current = true;
    setLeaving(true);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(onDone, reduced ? 0 : LEAVE_MS);
    return true;
  }, [onDone]);

  const dismiss = useCallback(
    (how: "later" | "close" | "escape") => {
      if (closing.current) return;
      recordPromoDismissed();
      pushPromoEvent(PROMO_EVENTS.dismiss, { promo_action: how });
      close();
    },
    [close],
  );

  // seen
  useEffect(() => {
    pushPromoEvent(PROMO_EVENTS.view);
  }, []);

  // Escape closes it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss("escape");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dismiss]);

  // the website chat opened beside it: step aside (not a dismissal)
  useEffect(() => {
    const id = setInterval(() => {
      if (chatOpen()) close();
    }, 1000);
    return () => clearInterval(id);
  }, [close]);

  const tryIt = () => {
    recordPromoClicked();
    pushPromoEvent(PROMO_EVENTS.click);
  };

  return (
    <div
      role="dialog"
      {...{ [PROMO_ATTR]: "" }}
      aria-labelledby={titleId}
      aria-describedby={textId}
      dir="rtl"
      className={`${styles.promo} ${leaving ? styles.leaving : ""} fixed inset-x-0 bottom-0 z-60 max-h-[40vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgb(0_0_0/0.12)] ring-1 ring-slate-100 sm:inset-x-auto sm:right-24 sm:bottom-4 sm:max-h-none sm:w-80 sm:rounded-2xl sm:pb-4 sm:shadow-2xl`}
    >
      {/* close */}
      <button
        type="button"
        onClick={() => dismiss("close")}
        aria-label="إغلاق"
        className="absolute top-2.5 left-2.5 flex size-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
      >
        <X className="size-4" strokeWidth={1.75} />
      </button>

      <div className="flex items-start gap-3 pl-8">
        {/* the mascot, waving once */}
        <div aria-hidden="true" className="size-14 shrink-0">
          <AgentMascot waveOnce />
        </div>
        <div className="space-y-1 pt-1">
          <h2 id={titleId} className="text-base font-bold text-slate-800">
            جديد في شاورني ✨
          </h2>
          <p id={textId} className="text-sm leading-6 text-slate-600">
            مساعد شاورني يسمع احتياجك، ويرشّح لك المستشار المناسب، ويجهّز حجزك في دقيقة.
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <Link
          href={AGENT_URL}
          onClick={tryIt}
          className="flex h-10 flex-1 items-center justify-center rounded-full bg-theme px-5 text-sm font-semibold text-white transition-colors hover:bg-theme-600"
        >
          جرّب المساعد
        </Link>
        <button
          type="button"
          onClick={() => dismiss("later")}
          className="h-10 rounded-full px-4 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          لاحقًا
        </button>
      </div>
    </div>
  );
}
