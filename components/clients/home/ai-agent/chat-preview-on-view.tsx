"use client";
// React & Next
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

// the looping preview's chunk (markup and css) loads only once the box scrolls into view
const ChatPreview = dynamic(
  () => import("@/components/clients/home/ai-agent/chat-preview").then((m) => m.ChatPreview),
  { ssr: false },
);

// the mascot's chunk (svg and css), loaded with the preview
const AgentMascot = dynamic(
  () => import("@/components/clients/home/ai-agent/agent-mascot").then((m) => m.AgentMascot),
  { ssr: false },
);

// the box keeps its size before and after, so nothing shifts when the preview arrives
export const ChatPreviewOnView = () => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative w-full">
      <div
        ref={ref}
        aria-hidden="true"
        className="h-88 w-full overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm"
      >
        {inView && <ChatPreview />}
      </div>

      {/* the mascot peeks over the preview's top corner on the empty side of its header (left in
          rtl); absolute, with a fixed size, so it takes no space and shifts nothing */}
      <div aria-hidden="true" className="absolute -top-4 left-3 h-14 w-14 md:-top-6 md:h-20 md:w-20">
        {inView && <AgentMascot />}
      </div>
    </div>
  );
};
