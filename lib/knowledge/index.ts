/**
 * The knowledge layer: what is true about Cadre AI, and how we know.
 *
 * This is the single source of factual truth for the bot. `prompt.ts` decides
 * what the model is told; `escalation.ts` decides where the bot stops; both
 * read from here. A change to Cadre's service list touches this directory only.
 *
 * Import from `lib/knowledge`, not from the individual modules.
 */

export type {
  Confidence,
  IsoDate,
  KnowledgeClaim,
  KnowledgeUnknown,
  SourceKind,
  UnknownStatus,
} from "./types";

export { claims, getClaim, isKnownClaimId, allClaimIds } from "./claims";
export { unknowns, getUnknown, allUnknownIds } from "./unknowns";
export type { UnknownId } from "./unknowns";

import { claims } from "./claims";
import { unknowns } from "./unknowns";

/**
 * Integrity check, run once at module load.
 *
 * Ids are the join key of the grounding contract: the server validates every
 * model-returned `sourceId` against them. A duplicate id would make `getClaim`
 * silently return whichever entry landed in the Map last, so a citation could
 * resolve to the wrong source while still looking valid.
 *
 * Runs when `lib/knowledge` is imported. It becomes part of the normal
 * build/runtime path once a consumer imports this module — until then nothing
 * loads it, so a passing build says nothing about id uniqueness. Verify
 * directly until Phase 3 wires the API route to this directory.
 *
 * Claim and unknown ids share one namespace so a `sourceId` can never be
 * ambiguous between the two.
 */
function assertUniqueIds(): void {
  const seen = new Set<string>();
  const duplicates: string[] = [];

  for (const id of [...claims.map((c) => c.id), ...unknowns.map((u) => u.id)]) {
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }

  if (duplicates.length > 0) {
    throw new Error(
      `lib/knowledge: duplicate id(s) across claims and unknowns: ${duplicates.join(", ")}. ` +
        `Ids must be unique - they are how the grounding contract resolves citations.`,
    );
  }
}

assertUniqueIds();

/** Counts for the engineering log and coverage reporting. */
export const knowledgeStats = {
  claimCount: claims.length,
  unknownCount: unknowns.length,
  /** The date of the curation pass that produced this corpus. */
  curatedAt: "2026-08-10",
} as const;
