"use client";
// React & Next
import { useRef, useState } from "react";

// constants
import { COMPOSER_PLACEHOLDER } from "@/constants/ai-agent/copy";
import { MAX_MESSAGE_CHARS } from "@/constants/ai-agent/limits";

// utils
import { cn } from "@/utils/utils";

// icons
import { ArrowUp, Square } from "lucide-react";

// props
interface Props {
  // a request is running (sending or streaming)
  busy: boolean;
  // nothing can be typed or sent (the terms aren't accepted yet)
  disabled?: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

// the textarea's tallest height, px
const MAX_HEIGHT = 160;

// the sticky composer: grows with the text, Enter sends, Shift+Enter adds a line, the stop button
// replaces send while a reply runs
export function Composer({ busy, disabled = false, onSend, onStop }: Props) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  // fit the textarea to its text
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  };

  const canSend = !busy && !disabled && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
    requestAnimationFrame(resize);
  };

  const nearLimit = text.length > MAX_MESSAGE_CHARS * 0.8;

  return (
    <div className="sticky bottom-0 bg-linear-to-t from-white via-white to-white/0 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
      <form
        className="mx-auto flex max-w-3xl items-end gap-2 rounded-3xl bg-white p-2 shadow-sm ring-1 ring-slate-200 focus-within:ring-slate-300"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={ref}
          rows={1}
          value={text}
          disabled={disabled}
          maxLength={MAX_MESSAGE_CHARS}
          placeholder={COMPOSER_PLACEHOLDER}
          aria-label={COMPOSER_PLACEHOLDER}
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
        />
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="إيقاف"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white transition-colors hover:bg-slate-700"
          >
            <Square className="size-3.5 fill-current" strokeWidth={1.5} />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="إرسال"
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors",
              canSend ? "bg-theme text-white hover:opacity-90" : "bg-slate-100 text-slate-400",
            )}
          >
            <ArrowUp className="size-4.5" strokeWidth={1.75} />
          </button>
        )}
      </form>
      {nearLimit && (
        <p className="mx-auto mt-1 max-w-3xl px-3 text-[11px] text-slate-400" dir="ltr">
          {text.length} / {MAX_MESSAGE_CHARS}
        </p>
      )}
    </div>
  );
}
