"use client";

// React & Next
import { useEffect } from "react";

// lib
import { recordAgentVisited } from "@/lib/ai-agent/promo";

// the agent page was opened (any way in: the promo, the menu, a link, typed): the home promo
// (AgentIntroLoader) never shows again on this device. renders nothing
export function AgentVisitMark() {
  useEffect(() => {
    recordAgentVisited();
  }, []);
  return null;
}
