/**
 * The one loading state. `/api/chat` never streams (ADR-006) — this is a
 * "the request is in flight" indicator, not a token-by-token render, and it
 * disappears the instant the complete response (or error) arrives.
 */
export function ThinkingBubble() {
  return (
    <div className="flex justify-start">
      <div
        role="status"
        aria-live="polite"
        aria-label="Cadre AI is thinking"
        className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-4 py-3"
      >
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
      </div>
    </div>
  );
}
