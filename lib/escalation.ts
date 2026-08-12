/**
 * The escalation boundary: where the bot stops, and what it says when it stops.
 *
 * Two halves, and the split is the point:
 *
 *   BEFORE the model — `screenForKnownGaps` matches the user's wording against
 *   the recorded gaps in `lib/knowledge/unknowns.ts`. This is **advisory**. It
 *   never blocks an answer, because keyword matching cannot tell "how do I get
 *   into the portal" (escalate) from "what is the portal for" (answerable), and
 *   a boundary that refuses good questions is its own kind of damage.
 *
 *   AFTER the model — `enforceGroundedResponse` is **binding**. It validates the
 *   ADR-006 contract, resolves every cited id against the knowledge base, and
 *   refuses to deliver a response that fabricated a citation, a price, a URL or
 *   a contact detail. Nothing here depends on the model having followed the
 *   prompt.
 *
 * `unknowns.ts` is the source of truth for what escalates. The gap list is not
 * restated here: rules and copy are keyed by `UnknownId`, so the compiler
 * rejects an entry that names a gap which does not exist, and `GAP_COPY` is a
 * total `Record<UnknownId, ...>` — adding an unknown without deciding how the
 * bot phrases it is a build failure, not a bot that improvises.
 *
 * Scope: this module decides where the bot stops. It makes no network calls and
 * knows nothing about OpenRouter.
 */

import {
  claims,
  getUnknown,
  isKnownClaimId,
  unknowns,
  type KnowledgeUnknown,
  type UnknownId,
} from "./knowledge";

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. The grounding contract — ADR-006, verified 2026-08-11
 * ═════════════════════════════════════════════════════════════════════════ */

export type Disposition = "answered" | "escalate" | "redirect";

/** The shape the model returns and the server validates. Do not widen. */
export interface GroundedResponse {
  readonly answer: string;
  readonly disposition: Disposition;
  readonly sourceIds: readonly string[];
}

const DISPOSITION_VALUES = ["answered", "escalate", "redirect"] as const;

export function isDisposition(value: unknown): value is Disposition {
  return (
    typeof value === "string" &&
    (DISPOSITION_VALUES as readonly string[]).includes(value)
  );
}

/**
 * The contract as a strict JSON schema, for the request wrapper's
 * `response_format`.
 *
 * It lives beside the validator deliberately. If the schema sent to the model
 * and the validator applied to its reply were maintained in two files, they
 * could drift, and the drift would look like a model failure. Byte-identical to
 * the schema in `scripts/verify-structured-output.mjs`, which is what was
 * actually verified against OpenRouter on 2026-08-11.
 *
 * `lib/openrouter.ts` (Phase 3) owns *how* the request is made and should import
 * this rather than restate it.
 */
export const GROUNDED_RESPONSE_JSON_SCHEMA = {
  name: "chatbot_response",
  strict: true,
  schema: {
    type: "object",
    properties: {
      answer: { type: "string" },
      disposition: {
        type: "string",
        enum: ["answered", "escalate", "redirect"],
      },
      sourceIds: { type: "array", items: { type: "string" } },
    },
    required: ["answer", "disposition", "sourceIds"],
    additionalProperties: false,
  },
} as const;

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. Handoff copy
 *
 * Every escalation must route somewhere real. The only routes that exist in the
 * curated sources are the "Talk to an AI Strategist" call-to-action and the
 * contact form — both from `booking-talk-to-strategist`. The bot has no ticket
 * system, no inbox, and no way to notify anyone, so nothing below promises that
 * a person will make contact. Inventing a follow-up process is the same class of
 * failure as inventing a price.
 * ═════════════════════════════════════════════════════════════════════════ */

/** The claim that supports the handoff sentence. Asserted to exist at load. */
const HANDOFF_CLAIM_ID = "booking-talk-to-strategist";

const HANDOFF_SENTENCE =
  'Cadre\'s team can answer this directly: the "Talk to an AI Strategist" ' +
  "call-to-action on cadreai.com, or the contact form at " +
  "https://cadreai.com/contact.";

interface GapCopy {
  /**
   * A short, user-facing noun phrase. Completes the status lead-in below, so it
   * has to read naturally after "I don't have ...".
   *
   * `KnowledgeUnknown.topic` is written for the curator — it is a search phrase
   * with synonyms in it — so it is not reused as user-facing copy.
   */
  readonly label: string;

  /**
   * One sentence of grounded nuance. Says what *is* known, or what the user
   * would otherwise wrongly conclude. Must be supportable by `supporting`.
   */
  readonly nuance?: string;

  /**
   * Claims that support the nuance. Cited in `sourceIds` alongside the handoff
   * claim — an escalation may cite the part it did state.
   */
  readonly supporting?: readonly string[];
}

/**
 * User-facing phrasing for every recorded gap.
 *
 * Total over `UnknownId` on purpose: a new unknown in `unknowns.ts` breaks the
 * build here until someone decides what the bot says about it.
 */
const GAP_COPY: Record<UnknownId, GapCopy> = {
  "service-pricing": {
    label: "Cadre's pricing",
    nuance:
      "There are no rates, fees or project costs in the Cadre material I have, and a made-up number would be worse than no number.",
  },
  "portal-access": {
    label: "the sign-in route for the Cadre client portal",
    nuance:
      "I can tell you what the portal is — it is where clients track their tools, agents, training and results — but no login page or access step appears in the material I have, so I would only be guessing at a link.",
    supporting: ["cadre-portal"],
  },
  "security-certifications-and-data-terms": {
    label:
      "Cadre's certifications, security posture, or contractual data-processing terms",
    nuance:
      "Nothing I have names a specific certification or audit in either direction, and I do not want to leave you with an impression either way on something this consequential.",
  },
  "case-study-outcome-figures": {
    label: "that particular case-study result",
    nuance:
      "Cadre publishes its case studies at https://cadreai.com/case-studies; beyond the couple of examples I can quote exactly, I would be working from memory.",
    supporting: ["case-studies-published"],
  },
  "named-client-references": {
    label: "Cadre's client names or references",
    nuance:
      "The published case studies identify each client only by industry, so there is no name for me to give you and I will not guess at one.",
    supporting: ["case-studies-published"],
  },
  "contract-terms-and-slas": {
    label:
      "contract terms, notice periods, service levels or cancellation details",
    nuance:
      "None of that is in the material I have, and it is not the sort of thing to approximate.",
  },
  "engagement-timelines": {
    label: "engagement timelines, start dates or availability",
    nuance:
      "The only published duration I have is the 45-day framing of the AI Transformation Intensive, which describes that one program and does not carry over to anything else.",
    supporting: ["ai-transformation-intensive-duration"],
  },
};

/**
 * Status-specific lead-ins.
 *
 * The three statuses mean different things and must not collapse into one
 * user-facing sentence: "it is not published" (not-found), "it is published but
 * not in my quotable set" (not-curated), and "nobody has checked" (not-checked)
 * would each be a lie if used for either of the others.
 */
function leadIn(unknown: KnowledgeUnknown, copy: GapCopy): string {
  switch (unknown.status) {
    case "not-found":
      return `I don't have ${copy.label} — it isn't in the Cadre material I've been given.`;
    case "not-curated":
      return `I can't give you ${copy.label} from what I have. It does exist in Cadre's own published material, but not among the specific facts I can quote from, and I'd rather point you at the source than paraphrase it.`;
    case "not-checked":
      return `I can't give you ${copy.label}. Nobody has checked it against Cadre's own material, so I won't answer from memory — that it hasn't been confirmed doesn't mean it isn't so.`;
  }
}

/**
 * Used where no recorded gap fits — an unsupported Cadre question that nobody
 * has catalogued, or a model response that failed validation on a turn whose
 * subject was not screened. Still names its limit rather than stonewalling.
 */
const GENERIC_ESCALATION_ANSWER =
  "I couldn't produce a verified answer to that safely this time. Please try " +
  "again, or reach out now if it can't wait. " +
  HANDOFF_SENTENCE;

/**
 * The escalation message for a recorded gap: names the specific gap, adds what
 * is genuinely known, routes to a real path. Never "I can't help with that".
 */
export function escalationMessageFor(unknownId: UnknownId): string {
  const unknown = getUnknown(unknownId);
  if (!unknown) return GENERIC_ESCALATION_ANSWER;

  const copy = GAP_COPY[unknownId];
  return [leadIn(unknown, copy), copy.nuance, HANDOFF_SENTENCE]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

/**
 * A complete, contract-valid escalation response.
 *
 * Used as the deterministic replacement when a model response fails validation,
 * and available to any caller that has already decided to escalate. `sourceIds`
 * carries the claims that support what the message actually states — escalations
 * may cite the grounded part.
 */
export function escalationResponse(unknownId?: UnknownId): GroundedResponse {
  if (!unknownId || !getUnknown(unknownId)) {
    return {
      answer: GENERIC_ESCALATION_ANSWER,
      disposition: "escalate",
      sourceIds: [HANDOFF_CLAIM_ID],
    };
  }

  const supporting = GAP_COPY[unknownId].supporting ?? [];
  return {
    answer: escalationMessageFor(unknownId),
    disposition: "escalate",
    sourceIds: [...new Set([...supporting, HANDOFF_CLAIM_ID])],
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. Pre-model screening — advisory
 *
 * Matches user wording against recorded gaps so the prompt can put the relevant
 * gap in front of the model for that turn. Deliberately liberal: a false
 * positive costs one extra paragraph of context, while a false negative costs a
 * gap the model was not reminded of. Nothing here can refuse an answer.
 * ═════════════════════════════════════════════════════════════════════════ */

interface GapRule {
  /** Stable rule name. Appears in logs; never contains user text. */
  readonly id: string;
  /** Compile-time checked against the ids in `unknowns.ts`. */
  readonly unknownId: UnknownId;
  /** Fires when this matches the normalised user message. */
  readonly pattern: RegExp;
  /** If present, must also match. Used to require intent, not just a topic. */
  readonly requires?: RegExp;
}

const GAP_RULES: readonly GapRule[] = [
  {
    id: "pricing-vocabulary",
    unknownId: "service-pricing",
    pattern:
      /[$£€]|\b(pricing|prices?|priced|cost|costs|costing|how much|quote|quotes|quoted|rate|rates|fee|fees|retainer|budget|budgets|charge|charges|afford|affordable|expensive|cheap|invoice|ballpark|order of magnitude|per hour|hourly|day rate|discount)\b/,
  },
  {
    // Requires access intent. "What is the portal?" is answerable from
    // `cadre-portal`; only "how do I get into it" is the gap.
    id: "portal-access-intent",
    unknownId: "portal-access",
    pattern: /\b(portal|client area|dashboard)\b/,
    requires:
      /\b(access|accessing|log ?in|sign ?in|get in|get into|url|link|where do i|how do i|invite|invited|set ?up|onboard\w*|password|credentials?|account)\b/,
  },
  {
    id: "credentials-vocabulary",
    unknownId: "portal-access",
    pattern:
      /\b(log ?in|logging in|sign ?in|signing in|password|credentials?|username|my account)\b/,
  },
  {
    id: "security-and-compliance-vocabulary",
    unknownId: "security-certifications-and-data-terms",
    pattern:
      /\b(soc ?2|iso ?27001|hipaa|fisma|glba|gdpr|ccpa|pci|certif\w*|compliance|compliant|audit\w*|penetration test|pen test|dpa|data processing agreement|baa|encrypt\w*|security posture|infosec|security review|security questionnaire)\b/,
  },
  {
    id: "client-identity-vocabulary",
    unknownId: "named-client-references",
    pattern:
      /\b(references?|referrals?|client list|customer list|logos|testimonial\w*|who are your clients|which companies|worked with|name\w* (?:of your )?clients?)\b/,
  },
  {
    id: "contract-vocabulary",
    unknownId: "contract-terms-and-slas",
    pattern:
      /\b(sla|slas|service level|contract\w*|msa|statement of work|sow|notice period|cancel\w*|refund\w*|terminat\w*|warrant\w*|guarantee[sd]?|liabilit\w*|indemnif\w*|payment terms)\b/,
  },
  {
    id: "timeline-vocabulary",
    unknownId: "engagement-timelines",
    pattern:
      /\b(how long|how quickly|how soon|timelines?|turnaround|lead time|start date|availability|available to start|when can you|when could you|delivery date|deadline|how many (?:days|weeks|months))\b/,
  },
  {
    id: "case-study-vocabulary",
    unknownId: "case-study-outcome-figures",
    pattern:
      /\b(case stud\w+|success stor\w+|proof points?|roi|results|outcomes|hours saved|savings)\b/,
  },
];

/** One recorded gap the current turn's wording touched. */
export interface GapMatch {
  readonly unknownId: UnknownId;
  readonly topic: string;
  readonly status: KnowledgeUnknown["status"];
  /** Which rules fired. Rule ids only — never the user's text. */
  readonly matchedRules: readonly string[];
}

/** Bounds regex work on a hostile input. */
const MAX_SCREENED_CHARS = 4000;

function normaliseForMatching(text: string): string {
  return text.slice(0, MAX_SCREENED_CHARS).toLowerCase().replace(/\s+/g, " ");
}

/**
 * Which recorded gaps this message's wording touches.
 *
 * Advisory only — the result feeds a turn-scoped notice in the prompt. It is
 * also passed to `enforceGroundedResponse`, which uses it to pick specific
 * replacement copy if the model's response has to be rejected.
 */
export function screenForKnownGaps(userMessage: string): readonly GapMatch[] {
  const text = normaliseForMatching(userMessage);
  const byUnknown = new Map<UnknownId, string[]>();

  for (const rule of GAP_RULES) {
    if (!rule.pattern.test(text)) continue;
    if (rule.requires && !rule.requires.test(text)) continue;
    const existing = byUnknown.get(rule.unknownId);
    if (existing) existing.push(rule.id);
    else byUnknown.set(rule.unknownId, [rule.id]);
  }

  const matches: GapMatch[] = [];
  for (const [unknownId, matchedRules] of byUnknown) {
    const unknown = getUnknown(unknownId);
    if (!unknown) continue; // unreachable: ids are compile-time checked
    matches.push({
      unknownId,
      topic: unknown.topic,
      status: unknown.status,
      matchedRules,
    });
  }
  return matches;
}

/**
 * Which gaps have a deterministic pre-model rule and which rely on the model
 * reading the prompt. Reported rather than hidden: a gap with no rule is not
 * unprotected — the binding post-model checks still apply — but it is one layer
 * thinner, and that is worth being able to see.
 */
export function deterministicRuleCoverage(): {
  readonly covered: readonly UnknownId[];
  readonly modelJudgementOnly: readonly UnknownId[];
} {
  const covered = new Set(GAP_RULES.map((r) => r.unknownId));
  const escalating = unknowns.filter((u) => u.escalate).map((u) => u.id);
  return {
    covered: escalating.filter((id) => covered.has(id)),
    modelJudgementOnly: escalating.filter((id) => !covered.has(id)),
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. Post-model enforcement — binding
 *
 * ADR-006 makes grounding a property the application checks. Everything below
 * runs on the model's reply and can refuse to deliver it.
 * ═════════════════════════════════════════════════════════════════════════ */

export type ViolationCode =
  /* shape */
  | "not-json"
  | "not-object"
  | "missing-answer"
  | "empty-answer"
  | "invalid-disposition"
  | "missing-source-ids"
  | "source-id-not-string"
  /* contract semantics */
  | "answered-without-sources"
  | "unknown-source-id"
  | "gap-id-cited-as-source"
  /* fabricated specifics */
  | "unsourced-monetary-figure"
  | "unsourced-url"
  | "unsourced-email"
  | "unsourced-phone-number"
  | "unsourced-regulatory-reference";

export type WarningCode =
  | "duplicate-source-id"
  | "unsupported-number"
  | "commitment-phrase"
  | "claim-id-in-answer-text"
  | "answered-over-screened-gap";

export interface ContractViolation {
  readonly code: ViolationCode;
  /** Log-safe detail. Model output only; never the user's message. */
  readonly detail: string;
}

export interface ContractWarning {
  readonly code: WarningCode;
  readonly detail: string;
}

export interface EnforcementResult {
  /**
   * `delivered` — the model's response passed and may be sent as-is.
   * `replaced`  — it did not; `response` is a deterministic escalation instead.
   */
  readonly outcome: "delivered" | "replaced";
  /** Always safe to send. */
  readonly response: GroundedResponse;
  readonly violations: readonly ContractViolation[];
  /** Delivered anyway, but worth logging. */
  readonly warnings: readonly ContractWarning[];
}

export interface EnforceOptions {
  /** From `screenForKnownGaps` on the same turn. Selects replacement copy. */
  readonly gapMatches?: readonly GapMatch[];
}

/* ── Corpus-derived allowlists ──────────────────────────────────────────────
 * Contact routes are checked against the whole corpus rather than the cited
 * claims: a URL, address or number either exists in Cadre's curated material or
 * the model invented it, and that is true whichever disposition it appears in.
 * An invented `cadreai.com/login` is the portal-access failure in its most
 * convincing form — a real domain, a plausible path, and no such page.
 * ------------------------------------------------------------------------- */

const CORPUS_TEXT = claims.map((c) => `${c.claim} ${c.source}`).join("\n");

const URL_PATTERN = /https?:\/\/[^\s<>()[\]"']+/gi;
/**
 * A Cadre path written without a scheme — "go to cadreai.com/portal" is how a
 * model actually phrases an invented link, and it would sail past a pattern that
 * insists on `https://`. `gocadre.ai` is included because it 308-redirects to
 * cadreai.com and so reads as legitimate; no path on it is curated.
 */
const BARE_PATH_PATTERN =
  /\b(?:www\.)?(?:cadreai\.com|gocadre\.ai)\/[^\s<>()[\]"']*/gi;
const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
/** 3-3-4 shaped. Deliberately does not match ISO dates such as 2026-08-10. */
const PHONE_PATTERN = /\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/g;
/** A currency symbol, or a number with a currency word attached. */
const MONEY_PATTERN =
  /[$£€]|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|dollars?|euros?|pounds?|gbp|eur)\b|\b(?:usd|gbp|eur)\s*\d/gi;
const NUMBER_PATTERN = /\d[\d,]*(?:\.\d+)?/g;
/**
 * Named regulations, standards and attestations. Checked only on `answered`,
 * where naming one that no cited claim mentions is an ungrounded statement about
 * a real company's regulatory position — in either direction. On `escalate` it
 * is left alone, because "I don't have anything on SOC 2 or ISO 27001" is the
 * correct answer and must stay sayable.
 */
const REGULATION_PATTERN =
  /\b(hipaa|fisma|glba|gdpr|ccpa|soc ?2|iso ?27001|pci[- ]?dss|ferpa|fedramp|hitrust|ada|wcag)\b/gi;
const CLAIM_ID_IN_TEXT_PATTERN = /\[([a-z0-9][a-z0-9-]*)\]/gi;
const COMMITMENT_PHRASE_PATTERN =
  /\b(we guarantee|guaranteed|risk[- ]free|money[- ]back|free of charge|at no cost|complimentary|unlimited|24\/7|same[- ]day|next[- ]day|within \d+ (?:hours|days|weeks)|fully compliant|soc ?2 certified|iso ?certified)\b/gi;

function matchesOf(text: string, pattern: RegExp): string[] {
  return Array.from(text.matchAll(pattern), (m) => m[0]);
}

/**
 * Comparison form for links: scheme and `www.` removed, trailing punctuation and
 * slashes trimmed. Both the allowlist and the answer are normalised through
 * this, so `https://cadreai.com/contact.` and `cadreai.com/contact` compare
 * equal — the check is about which page is being pointed at, not how it was
 * typed.
 */
function normaliseUrl(url: string): string {
  return url
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[.,;:!?)\]]+$/, "")
    .replace(/\/+$/, "");
}

function linksIn(text: string): string[] {
  return [...matchesOf(text, URL_PATTERN), ...matchesOf(text, BARE_PATH_PATTERN)];
}

function digitsOnly(text: string): string {
  return text.replace(/\D/g, "");
}

/** Comparison form: lowercase, commas and spaces removed. */
function compact(text: string): string {
  return text.toLowerCase().replace(/[\s,]/g, "");
}

const ALLOWED_URLS: ReadonlySet<string> = new Set(
  linksIn(CORPUS_TEXT).map(normaliseUrl),
);
const ALLOWED_EMAILS: ReadonlySet<string> = new Set(
  matchesOf(CORPUS_TEXT, EMAIL_PATTERN).map((e) => e.toLowerCase()),
);
const ALLOWED_PHONE_DIGITS: ReadonlySet<string> = new Set(
  matchesOf(CORPUS_TEXT, PHONE_PATTERN).map(digitsOnly),
);

/* ── Validation ───────────────────────────────────────────────────────────── */

interface ParsedShape {
  readonly answer: string;
  readonly disposition: Disposition;
  readonly sourceIds: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Shape-checks the model's reply.
 *
 * Accepts the raw JSON string (what OpenRouter puts in `message.content`) or an
 * already-parsed value, so the caller cannot get this wrong by choosing one.
 */
function parseShape(raw: unknown): {
  parsed?: ParsedShape;
  violations: ContractViolation[];
} {
  const violations: ContractViolation[] = [];

  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return {
        violations: [
          { code: "not-json", detail: "response content was not valid JSON" },
        ],
      };
    }
  }

  if (!isRecord(value)) {
    return {
      violations: [
        {
          code: "not-object",
          detail: `expected a JSON object, received ${
            value === null ? "null" : Array.isArray(value) ? "array" : typeof value
          }`,
        },
      ],
    };
  }

  const answerRaw = value.answer;
  const answer = typeof answerRaw === "string" ? answerRaw.trim() : "";
  if (typeof answerRaw !== "string") {
    violations.push({
      code: "missing-answer",
      detail: `answer was ${typeof answerRaw}, expected string`,
    });
  } else if (answer.length === 0) {
    violations.push({ code: "empty-answer", detail: "answer was empty" });
  }

  const disposition = value.disposition;
  if (!isDisposition(disposition)) {
    violations.push({
      code: "invalid-disposition",
      detail: `disposition was ${JSON.stringify(disposition)}`,
    });
  }

  const sourceIdsRaw = value.sourceIds;
  const sourceIds: string[] = [];
  if (!Array.isArray(sourceIdsRaw)) {
    violations.push({
      code: "missing-source-ids",
      detail: `sourceIds was ${typeof sourceIdsRaw}, expected array`,
    });
  } else {
    for (const entry of sourceIdsRaw) {
      if (typeof entry !== "string") {
        violations.push({
          code: "source-id-not-string",
          detail: `sourceIds contained a ${typeof entry}`,
        });
        continue;
      }
      const trimmed = entry.trim();
      if (trimmed.length > 0) sourceIds.push(trimmed);
    }
  }

  if (violations.length > 0) return { violations };

  return {
    parsed: {
      answer,
      disposition: disposition as Disposition,
      sourceIds,
    },
    violations,
  };
}

/** Citation rules. This is the ADR-006 guarantee, and it is not negotiable. */
function checkCitations(parsed: ParsedShape): {
  violations: ContractViolation[];
  warnings: ContractWarning[];
  deduped: string[];
} {
  const violations: ContractViolation[] = [];
  const warnings: ContractWarning[] = [];
  const seen = new Set<string>();
  const deduped: string[] = [];

  for (const id of parsed.sourceIds) {
    if (seen.has(id)) {
      warnings.push({
        code: "duplicate-source-id",
        detail: `sourceIds listed "${id}" more than once`,
      });
      continue;
    }
    seen.add(id);
    deduped.push(id);

    if (isKnownClaimId(id)) continue;

    // A gap id is a real id in the wrong role: gaps record what is *not*
    // known, so citing one as a source inverts its meaning. Worth its own code
    // — it points at a prompt problem, not a hallucination.
    if (getUnknown(id)) {
      violations.push({
        code: "gap-id-cited-as-source",
        detail: `"${id}" is a recorded gap, not a claim, and cannot be a source`,
      });
      continue;
    }

    violations.push({
      code: "unknown-source-id",
      detail: `"${id}" does not exist in lib/knowledge - fabricated citation`,
    });
  }

  if (parsed.disposition === "answered" && deduped.length === 0) {
    violations.push({
      code: "answered-without-sources",
      detail: "disposition was answered with no sourceIds",
    });
  }

  return { violations, warnings, deduped };
}

/**
 * Fabricated specifics: money, links, contact details, named regulations.
 *
 * Every check here compares the answer against what the response actually cited,
 * or against the whole curated corpus. None of them asks whether the answer
 * sounds plausible.
 *
 * Money is checked against the *cited* claims and blocks every disposition. No
 * curated claim contains a currency figure — the $30 platform-licence figure on
 * /strategy and the $50 tool figure on /ai-engineering were deliberately
 * excluded because both are third-party product costs, not Cadre's fees — so in
 * practice any monetary figure fails.
 *
 * That over-blocks one honest sentence: correcting a user who quotes the $30
 * figure back at us would be refused too, and replaced with a plain escalation.
 * That trade is taken deliberately. A slightly worse escalation is recoverable;
 * a fabricated price attributed to a real company is the P0 this product exists
 * to prevent, and the prompt already tells the model to describe such figures in
 * words rather than numerals.
 */
function checkFabricatedSpecifics(
  parsed: ParsedShape,
  citedText: string,
): ContractViolation[] {
  const violations: ContractViolation[] = [];
  const citedCompact = compact(citedText);

  for (const money of new Set(matchesOf(parsed.answer, MONEY_PATTERN))) {
    if (citedCompact.includes(compact(money))) continue;
    violations.push({
      code: "unsourced-monetary-figure",
      detail: `answer contained "${money}", which no cited claim states`,
    });
  }

  // Deduped on the normalised form: a full URL and the bare path inside it are
  // the same link and should not produce two violations.
  for (const link of new Set(linksIn(parsed.answer).map(normaliseUrl))) {
    if (ALLOWED_URLS.has(link)) continue;
    violations.push({
      code: "unsourced-url",
      detail: `answer pointed at "${link}", which appears in no curated claim`,
    });
  }

  for (const email of new Set(matchesOf(parsed.answer, EMAIL_PATTERN))) {
    if (ALLOWED_EMAILS.has(email.toLowerCase())) continue;
    violations.push({
      code: "unsourced-email",
      detail: `answer gave the address "${email}", which appears in no curated claim`,
    });
  }

  for (const phone of new Set(matchesOf(parsed.answer, PHONE_PATTERN))) {
    if (ALLOWED_PHONE_DIGITS.has(digitsOnly(phone))) continue;
    violations.push({
      code: "unsourced-phone-number",
      detail: `answer gave the number "${phone}", which appears in no curated claim`,
    });
  }

  if (parsed.disposition === "answered") {
    for (const reg of new Set(matchesOf(parsed.answer, REGULATION_PATTERN))) {
      if (citedCompact.includes(compact(reg))) continue;
      violations.push({
        code: "unsourced-regulatory-reference",
        detail: `answered response named "${reg}", which no cited claim mentions`,
      });
    }
  }

  return violations;
}

/**
 * Signals, not verdicts.
 *
 * These fire on patterns that are usually wrong but sometimes legitimate — a
 * number the model rephrased, a word like "unlimited" inside a quoted service
 * description. Blocking on them would refuse correct answers, so they are
 * logged for review instead. Phase 5 reads these; they are the cheap way to
 * find out whether the blocking rules are set at the right level.
 */
function collectWarnings(
  parsed: ParsedShape,
  citedText: string,
  gapMatches: readonly GapMatch[],
): ContractWarning[] {
  const warnings: ContractWarning[] = [];

  for (const [, id] of parsed.answer.matchAll(CLAIM_ID_IN_TEXT_PATTERN)) {
    if (isKnownClaimId(id)) {
      warnings.push({
        code: "claim-id-in-answer-text",
        detail: `answer text exposed the internal id "${id}"`,
      });
    }
  }

  if (parsed.disposition === "answered") {
    const citedCompact = compact(citedText);
    const unsupported = new Set<string>();
    for (const num of matchesOf(parsed.answer, NUMBER_PATTERN)) {
      if (!citedCompact.includes(compact(num))) unsupported.add(num);
    }
    for (const num of Array.from(unsupported).slice(0, 5)) {
      warnings.push({
        code: "unsupported-number",
        detail: `answered response used "${num}", absent from every cited claim`,
      });
    }

    for (const phrase of new Set(
      matchesOf(parsed.answer, COMMITMENT_PHRASE_PATTERN),
    )) {
      warnings.push({
        code: "commitment-phrase",
        detail: `answered response used commitment wording: "${phrase}"`,
      });
    }

    if (gapMatches.length > 0) {
      warnings.push({
        code: "answered-over-screened-gap",
        detail: `answered while the turn matched recorded gap(s): ${gapMatches
          .map((m) => m.unknownId)
          .join(", ")}`,
      });
    }
  }

  return warnings;
}

function citedClaimText(sourceIds: readonly string[]): string {
  return claims
    .filter((c) => sourceIds.includes(c.id))
    .map((c) => `${c.claim} ${c.source}`)
    .join("\n");
}

/**
 * Validate a model response against the grounding contract and return something
 * safe to send either way.
 *
 * The caller delivers `result.response` unconditionally and logs
 * `result.violations`. That keeps the decision here rather than in the route:
 * an invalid response never reaches a user, and the replacement is a real
 * escalation rather than an error message.
 */
export function enforceGroundedResponse(
  raw: unknown,
  options: EnforceOptions = {},
): EnforcementResult {
  const gapMatches = options.gapMatches ?? [];
  const replacement = (violations: readonly ContractViolation[]) => ({
    outcome: "replaced" as const,
    response: escalationResponse(gapMatches[0]?.unknownId),
    violations,
    warnings: [] as readonly ContractWarning[],
  });

  const { parsed, violations: shapeViolations } = parseShape(raw);
  if (!parsed) return replacement(shapeViolations);

  const citations = checkCitations(parsed);
  const citedText = citedClaimText(citations.deduped);
  const fabrication = checkFabricatedSpecifics(parsed, citedText);
  const violations = [...citations.violations, ...fabrication];

  if (violations.length > 0) return replacement(violations);

  return {
    outcome: "delivered",
    response: {
      answer: parsed.answer,
      disposition: parsed.disposition,
      sourceIds: citations.deduped,
    },
    violations: [],
    warnings: [
      ...citations.warnings,
      ...collectWarnings(parsed, citedText, gapMatches),
    ],
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. Load-time integrity
 *
 * Checks that cannot be expressed in the type system: that the handoff claim
 * still exists, that every screening rule targets a gap still marked escalating,
 * and that the supporting claims in the copy above still resolve.
 *
 * HONEST SCOPE, as of Phase 2: this runs on module import, and nothing imports
 * `lib/escalation` or `lib/prompt` yet — the chat route arrives in Phase 3. So a
 * green build says nothing about whether this has ever executed, exactly as the
 * duplicate-id guard in `lib/knowledge` never fired during Phase 1. It becomes
 * load-bearing the moment the route imports either module; until then, treat it
 * as written but unexercised.
 * ═════════════════════════════════════════════════════════════════════════ */

function assertEscalationIntegrity(): void {
  const problems: string[] = [];

  if (!isKnownClaimId(HANDOFF_CLAIM_ID)) {
    problems.push(
      `handoff claim "${HANDOFF_CLAIM_ID}" is missing from lib/knowledge - every escalation cites it`,
    );
  }

  for (const rule of GAP_RULES) {
    const unknown = getUnknown(rule.unknownId);
    if (!unknown) {
      problems.push(
        `rule "${rule.id}" targets "${rule.unknownId}", which is not in unknowns.ts`,
      );
    } else if (!unknown.escalate) {
      problems.push(
        `rule "${rule.id}" targets "${rule.unknownId}", which is marked escalate: false`,
      );
    }
  }

  for (const [unknownId, copy] of Object.entries(GAP_COPY) as [
    UnknownId,
    GapCopy,
  ][]) {
    for (const claimId of copy.supporting ?? []) {
      if (!isKnownClaimId(claimId)) {
        problems.push(
          `escalation copy for "${unknownId}" cites claim "${claimId}", which does not exist`,
        );
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`lib/escalation: ${problems.join("; ")}`);
  }
}

assertEscalationIntegrity();
