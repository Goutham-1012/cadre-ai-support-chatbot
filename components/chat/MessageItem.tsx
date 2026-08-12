/**
 * Renders one bubble. The branch is on `message.kind`, and for assistant
 * messages the *styling* branches on `message.disposition` — the literal
 * field from the route, never on `message.sources.length`. `escalate`
 * responses routinely carry `sources` (the booking claim); that must not
 * make an escalation look like a grounded answer, so the disposition alone
 * decides which of the three assistant styles applies, and `SourceList`
 * renders identically underneath any of them.
 */
import type { DisplayMessage, Disposition } from "./types";
import { SourceList } from "./SourceList";
import { linkifyAnswer } from "./linkify";

const DISPOSITION_META: Record<
  Disposition,
  { readonly label: string; readonly badgeClass: string; readonly bubbleClass: string }
> = {
  answered: {
    label: "Answered",
    badgeClass: "bg-emerald-100 text-emerald-800",
    bubbleClass: "border border-zinc-200 bg-white",
  },
  escalate: {
    label: "Handoff to Cadre's team",
    badgeClass: "bg-amber-100 text-amber-900",
    bubbleClass: "border border-amber-200 bg-amber-50",
  },
  redirect: {
    label: "Outside what I cover",
    badgeClass: "bg-zinc-200 text-zinc-700",
    bubbleClass: "border border-zinc-200 bg-zinc-100",
  },
};

interface MessageItemProps {
  readonly message: DisplayMessage;
  readonly onRetry: (id: string, retryText: string) => void;
  readonly retryDisabled: boolean;
}

/**
 * Render body text with allowlisted URLs as real anchors.
 *
 * Segments come from `linkifyAnswer`, which returns data rather than markup —
 * nothing here uses `dangerouslySetInnerHTML`. Text segments are emitted
 * verbatim, so the parent's `whitespace-pre-wrap` still preserves line breaks
 * and spacing exactly as before.
 */
function LinkedText({
  text,
  sources,
}: {
  readonly text: string;
  readonly sources?: readonly { readonly source: string }[];
}) {
  const segments = linkifyAnswer(text, sources);

  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === "link" ? (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
          >
            {segment.label}
          </a>
        ) : (
          <span key={index}>{segment.value}</span>
        ),
      )}
    </>
  );
}

export function MessageItem({ message, onRetry, retryDisabled }: MessageItemProps) {
  if (message.kind === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-900 px-4 py-2.5 text-white sm:max-w-[75%] lg:max-w-2xl">
          <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
        </div>
      </div>
    );
  }

  if (message.kind === "error") {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-red-200 bg-red-50 px-4 py-2.5 sm:max-w-[75%] lg:max-w-2xl">
          <span className="mb-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
            Error
          </span>
          {/* error.message rendered verbatim: no prefix, no rewrite, no second
              mapping. Linkified only — the text itself is unchanged, and the
              same cadreai.com allowlist applies, so the contact route the route
              handler points at is clickable here too. */}
          <p className="whitespace-pre-wrap break-words text-sm text-red-900">
            <LinkedText text={message.message} />
          </p>
          <button
            type="button"
            onClick={() => onRetry(message.id, message.retryText)}
            disabled={retryDisabled}
            className="mt-2 text-xs font-medium text-red-700 underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // message.kind === "assistant" — the branch is on the literal disposition.
  const meta = DISPOSITION_META[message.disposition];
  return (
    <div className="flex justify-start">
      <div
        className={`max-w-[85%] rounded-2xl rounded-bl-sm px-4 py-2.5 sm:max-w-[75%] lg:max-w-2xl ${meta.bubbleClass}`}
      >
        <span
          className={`mb-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
        >
          {meta.label}
        </span>
        <p className="whitespace-pre-wrap break-words text-sm text-zinc-900">
          <LinkedText text={message.answer} sources={message.sources} />
        </p>
        <SourceList sources={message.sources} />
      </div>
    </div>
  );
}
