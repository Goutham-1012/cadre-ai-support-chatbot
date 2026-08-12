/**
 * Types for the curated knowledge layer.
 *
 * This module defines *what a fact is* in this system. It deliberately has no
 * dependencies: `prompt.ts` and `escalation.ts` consume these shapes, they do
 * not define them.
 *
 * Curation rules these types exist to enforce (see CLAUDE.md):
 *   - No entry without a source.
 *   - Atomic claims only. If checking a claim needs two pages, it is two claims.
 *   - Never raw page dumps. Page text leaks unrelated facts into answers.
 */

/**
 * The only two trusted origins. Nothing else qualifies — not general knowledge
 * about consultancies, not other domains, not inference from adjacent facts.
 *
 * `gocadre.ai` 308-redirects to cadreai.com; cadreai.com is canonical.
 */
export type SourceKind = "cadreai.com" | "take-home-brief";

/** ISO date, `YYYY-MM-DD`. The date the page was actually read. */
export type IsoDate = string;

/**
 * How much the curator trusts the transcription of this claim.
 *
 * `high`   — wording read directly and unambiguously; safe to state plainly.
 * `medium` — grounded, but the exact wording or a proper noun carries some
 *            transcription risk, or the claim is commitment-adjacent. Worth a
 *            human re-check before it is leaned on hard.
 */
export type Confidence = "high" | "medium";

/**
 * One checkable assertion about Cadre AI.
 *
 * A reader should be able to open `source`, find the supporting text, and agree
 * or disagree without interpretation.
 */
export interface KnowledgeClaim {
  /**
   * Semantic, unique, stable. Validated against model-returned `sourceIds` by
   * the grounding contract, so renaming after that point requires updating
   * every consumer or adding an explicit alias.
   */
  readonly id: string;

  /** A single assertion. Not a paragraph, not a page excerpt. */
  readonly claim: string;

  /**
   * The exact page URL the claim was read on — not the site root, not a section
   * anchor that was not verified. For brief-sourced claims, the specific
   * document location.
   */
  readonly source: string;

  readonly sourceKind: SourceKind;

  /** The date this specific claim was read. Never copied forward from a sibling. */
  readonly verifiedAt: IsoDate;

  readonly confidence: Confidence;

  /**
   * A misreading this claim invites, and the correction. Present only where the
   * claim could plausibly be over-read into a commitment, a guarantee, or a
   * price. Surface this to the model alongside the claim.
   */
  readonly caution?: string;
}

/**
 * Why a topic is not answerable from `claims`.
 *
 * These are three different situations and must not be conflated — consumers
 * may branch on this value, so it has to mean exactly what it says.
 *
 * `not-found`   — pages were read; the information is not on them.
 * `not-checked` — named here so it is not mistaken for a negative result.
 * `not-curated` — the information *was* found in a trusted source but was
 *                 deliberately not turned into claims, or only partly so.
 *                 Absence from `claims` is a curation decision here, not a gap
 *                 in the sources.
 */
export type UnknownStatus = "not-found" | "not-checked" | "not-curated";

/**
 * A recorded gap. Unknowns are a data structure, not a comment — a missing
 * entry here becomes a bot that improvises.
 *
 * A negative result is a finding. "Read /contact, /services, /about — no
 * service pricing on any" tells the next person where not to look again.
 */
export interface KnowledgeUnknown {
  readonly id: string;

  /** The user-facing subject this gap covers, e.g. "service pricing". */
  readonly topic: string;

  readonly status: UnknownStatus;

  /**
   * What was actually established. Scope- and date-bounded: "not found in the
   * sources reviewed", never "does not exist anywhere".
   */
  readonly finding: string;

  /** Exactly which URLs or documents were read to reach `finding`. */
  readonly sourcesChecked: readonly string[];

  readonly checkedAt: IsoDate;

  /**
   * True where the bot must hand off rather than attempt an answer. Every entry
   * here is currently `true`; the field is explicit so a future non-escalating
   * gap (e.g. one answered by a claim added later) cannot be introduced silently.
   */
  readonly escalate: boolean;
}
