"use client";
// React & Next
import { useCallback, useEffect, useRef } from "react";

// keeps a scroll container pinned to the bottom while its content grows (streaming text, cards),
// unless the reader scrolled up; toBottom() pins it again (after sending a message). the container's
// first child is the observed content
export function useAutoScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = ref.current;
    const content = el?.firstElementChild;
    if (!el || !content) return;

    // pinned while the reader is near the bottom
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    };

    // content grew: follow it
    const observer = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });

    el.addEventListener("scroll", onScroll, { passive: true });
    observer.observe(content);
    return () => {
      el.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  const toBottom = useCallback(() => {
    pinned.current = true;
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, []);

  return { ref, toBottom };
}
