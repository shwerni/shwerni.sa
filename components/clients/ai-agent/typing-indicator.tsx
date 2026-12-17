// the three dots shown until the reply's first token (styles/ai-agent.css)
export function TypingIndicator() {
  return (
    <div className="flex h-6 items-center gap-1" role="status" aria-label="يكتب الآن">
      <span className="ai-agent-dot size-1.5 rounded-full bg-slate-400" />
      <span className="ai-agent-dot size-1.5 rounded-full bg-slate-400" />
      <span className="ai-agent-dot size-1.5 rounded-full bg-slate-400" />
    </div>
  );
}
