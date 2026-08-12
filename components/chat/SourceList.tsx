/**
 * Renders `sources` exactly as the disposition-agnostic provenance list it
 * is: `answered` and `escalate` responses show it the same way, because
 * having sources is not what tells them apart (see `Chat.tsx`).
 *
 * The rule that matters is per-entry, not per-response: `sourceKind` decides
 * whether an entry is a real link or a citation label.
 *   "cadreai.com"       -> a real `<a href>` to `source.source`, which the
 *                          server already resolved from the knowledge base.
 *   "take-home-brief"   -> plain text. The brief is a local, gitignored PDF;
 *                          there is no URL to link to. Never construct one
 *                          from the citation string.
 */
import type { ApiSource } from "./types";

interface SourceListProps {
  readonly sources: readonly ApiSource[];
}

export function SourceList({ sources }: SourceListProps) {
  if (sources.length === 0) return null;

  return (
    <div className="mt-2 border-t border-black/10 pt-2">
      <p className="text-xs font-medium text-zinc-500">Sources</p>
      <ul className="mt-1 space-y-1">
        {sources.map((source) => (
          <li key={source.id} className="text-xs text-zinc-500">
            {source.sourceKind === "cadreai.com" ? (
              <a
                href={source.source}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-zinc-600 underline underline-offset-2 hover:text-zinc-900"
              >
                {source.source}
              </a>
            ) : (
              <span className="break-words text-zinc-600">{source.source}</span>
            )}
            <span className="text-zinc-400"> · verified {source.verifiedAt}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
