// styles
import styles from "@/components/clients/home/ai-agent/chat-preview.module.css";

// the title as plain text: importing AGENT_TITLE would bring all of constants/ai-agent/copy.ts
// (the chat's copy, ~5 KB) into this chunk
const TITLE = "مساعد شاورني";

// a looping, css-only picture of the ai assistant: the client's message, the typing dots, the reply
// and a consultant card sliding in, then the booking ready. decorative (its box is aria-hidden);
// static for prefers-reduced-motion
export const ChatPreview = () => {
  return (
    <div className={`${styles.preview} flex h-full flex-col`} dir="rtl">
      {/* header */}
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
        <span className="h-2 w-2 rounded-full bg-theme" />
        <span className="text-sm font-semibold text-gray-800">{TITLE}</span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* the client's message: the end side (left in rtl), like the agent page */}
        <div className={`${styles.client} max-w-[80%] self-end rounded-2xl rounded-se-sm bg-slate-100 px-3 py-2 text-xs leading-5 text-slate-800`}>
          أبغى مستشار أسري يساعدني أنا وزوجتي، ويكون متاح بكرة المسا
        </div>

        {/* typing, then the reply in the same place */}
        <div className="grid self-start">
          <div className={`${styles.typing} col-start-1 row-start-1 flex w-fit items-center gap-1 self-center rounded-2xl rounded-ss-sm bg-theme-50 px-3 py-2.5`}>
            <span className={styles.dot} />
            <span className={styles.dot} />
            <span className={styles.dot} />
          </div>
          <div className={`${styles.reply} col-start-1 row-start-1 rounded-2xl rounded-ss-sm bg-theme-50 px-3 py-2 text-xs leading-5 text-gray-800`}>
            لقيت لك مستشار مناسب ومتاح بكرة 👇
          </div>
        </div>

        {/* the consultant card */}
        <div className={`${styles.card} self-start w-[85%] rounded-xl border border-theme/15 bg-white p-3 shadow-sm`}>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-theme/15 text-theme">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-900">مستشار أسري معتمد</p>
              <p className="text-[11px] text-gray-500">★ 4.9 · خبرة ١٠ سنوات</p>
            </div>
          </div>
          <div className="mt-2.5 flex gap-1.5">
            <span className="rounded-md bg-white px-2 py-1 text-[11px] font-medium text-theme ring-1 ring-theme/20">
              ٧:٠٠ م
            </span>
            <span className="rounded-md bg-theme px-2 py-1 text-[11px] font-medium text-white">
              ٨:٣٠ م
            </span>
            <span className="rounded-md bg-white px-2 py-1 text-[11px] font-medium text-theme ring-1 ring-theme/20">
              ٩:٠٠ م
            </span>
          </div>
        </div>

        {/* the booking, ready */}
        <div className={`${styles.ready} self-start rounded-full bg-green-50 px-3 py-1.5 text-[11px] font-semibold text-green-700 ring-1 ring-green-200`}>
          ✓ جهّزت لك الحجز، باقي الدفع
        </div>
      </div>
    </div>
  );
};
