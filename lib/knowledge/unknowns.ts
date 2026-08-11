import type { KnowledgeUnknown } from "./types";

/**
 * Recorded gaps.
 *
 * These are findings, not omissions. Each entry names the pages that were
 * actually read to establish it, so the next person knows where not to look
 * again.
 *
 * Every `finding` is scope- and date-bounded. A handful of page reads can
 * establish "not present in the sources reviewed on this date". It cannot
 * establish "Cadre publishes this nowhere", and no entry here claims that.
 */

/**
 * The cadreai.com pages fetched and read during the 2026-08-10 curation pass.
 * All returned content successfully.
 */
const PAGES_READ_2026_08_10 = [
  "https://cadreai.com/",
  "https://cadreai.com/strategy",
  "https://cadreai.com/ai-transformation-intensive",
  "https://cadreai.com/leadership-facilitation",
  "https://cadreai.com/ai-engineering",
  "https://cadreai.com/agents",
  "https://cadreai.com/industries",
  "https://cadreai.com/departments",
  "https://cadreai.com/case-studies",
  "https://cadreai.com/about",
  "https://cadreai.com/contact",
  "https://cadreai.com/sitemap.xml",
] as const;

/**
 * Legal pages read on 2026-08-10, in a later pass than the list above.
 *
 * Held separately on purpose. They were read for data-handling, security and
 * industry-regulation content specifically, and were NOT exhaustively reviewed
 * for every topic, so they are added only to the unknowns whose subject matter
 * was actually examined on them. /legal/cookie-policy and /legal/privacy-rights
 * remain unread.
 */
const LEGAL_PAGES_READ_2026_08_10 = [
  "https://cadreai.com/terms-of-service",
  "https://cadreai.com/legal/privacy-policy",
] as const;

/**
 * `as const satisfies` rather than a plain annotation, so `UnknownId` below is a
 * union of the actual ids rather than `string`.
 *
 * That is what makes `lib/escalation.ts` able to hold a *total* map of
 * user-facing copy keyed by gap: adding an unknown here without deciding what
 * the bot says about it becomes a compile error instead of a bot that
 * improvises. `satisfies` keeps every entry type-checked against
 * `KnowledgeUnknown`, so nothing is loosened.
 */
export const unknowns = [
  {
    id: "service-pricing",
    topic:
      "What Cadre AI charges - service pricing, rates, retainers, project cost, engagement fees",
    status: "not-found",
    finding:
      "No Cadre AI service pricing was found in the official sources reviewed as of 2026-08-10. The AI Transformation Intensive page describes the engagement in full and carries no price, fee, or investment figure; every call to action there routes to 'Talk to an AI Strategist'. Pricing must always escalate to a human. Note two decoys on the site that must never be reported as Cadre's prices: /strategy cites roughly $30 per employee per month for a third-party AI command-center licence (ChatGPT, Copilot or Claude) under Pillar 2, and /ai-engineering uses a '$50/month tool' as a rhetorical example of off-the-shelf software. Both are third-party product costs, not Cadre service pricing.",
    sourcesChecked: PAGES_READ_2026_08_10,
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "portal-access",
    topic:
      "How a client signs in to, or gets access to, the Cadre portal that tracks tools, agents, training and results",
    status: "not-found",
    finding:
      "The portal's existence and purpose ARE verified - /ai-engineering, /leadership-facilitation and /strategy each state that Cadre gives clients a centralized portal to track tools, agents, training and results. How a client accesses it is not. No sign-in page, portal URL, onboarding step, or credential process appears on any page reviewed. The published sitemap was enumerated in full (102 URLs) and contains no portal, login, app, or client-area route. A direct request to https://cadreai.com/portal returned HTTP 404. Route access requests to the Cadre team rather than guessing a URL.",
    sourcesChecked: [
      ...PAGES_READ_2026_08_10,
      "https://cadreai.com/portal (HTTP 404)",
    ],
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "security-certifications-and-data-terms",
    topic:
      "Cadre AI's own security posture, compliance certifications (SOC 2, ISO 27001, GDPR, HIPAA), and contractual data-processing terms",
    status: "not-found",
    finding:
      "STILL ESCALATING. /terms-of-service and /legal/privacy-policy have now been read. They yielded four curated claims (`terms-industry-specific-regulations`, `terms-glba-restriction`, `privacy-security-measures`, `privacy-data-retention`), but NO named certification, audit, attestation, or contractual data-processing commitment appeared on either. The privacy policy's safeguard language is generic - appropriate technical and organisational measures - and names no standard. /strategy separately describes what Cadre helps CLIENTS do about data security, which is not a statement about Cadre's own systems. Absence of certification language on two pages is NOT evidence that no certification exists, so never state that Cadre lacks one; escalate instead. /legal/cookie-policy and /legal/privacy-rights remain unread.",
    sourcesChecked: [
      ...PAGES_READ_2026_08_10,
      ...LEGAL_PAGES_READ_2026_08_10,
    ],
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "case-study-outcome-figures",
    topic:
      "Case-study results beyond the two representative examples curated as claims",
    status: "not-curated",
    finding:
      "NARROWED - this no longer means all case-study figures are off-limits. Two representative outcomes published by Cadre ARE curated as claims (`case-study-lead-processing-agent`, `case-study-supplier-automation`) and may be stated, attributed to Cadre. What remains ungroundable is the rest: the /case-studies page carries further headline figures that were read but not individually curated, and no figure on the page can be tied to an identifiable client because every client is labelled a non-disclosed company. For results outside the two curated examples, point users to https://cadreai.com/case-studies or to a strategist rather than quoting a number from memory. Never present any curated figure as a forecast or expected outcome.",
    sourcesChecked: ["https://cadreai.com/case-studies"],
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "named-client-references",
    topic: "Which companies are Cadre AI clients; named references and logos",
    status: "not-found",
    finding:
      "No client is named in the sources reviewed. Every case study on /case-studies identifies the client as a non-disclosed company, giving only the industry. Never name, guess at, or confirm a client. Referral and reference requests go to the Cadre team.",
    sourcesChecked: [
      "https://cadreai.com/case-studies",
      "https://cadreai.com/about",
      "https://cadreai.com/",
    ],
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "contract-terms-and-slas",
    topic:
      "Contract length, notice periods, SLAs, support-response guarantees, refunds, and cancellation terms",
    status: "not-found",
    finding:
      "No SLA, support-response guarantee, notice period, refund or cancellation term was found. /terms-of-service has now been read, but for data-handling and industry-regulation content specifically - it was not exhaustively reviewed for service levels or cancellation, so treat this as 'nothing surfaced' rather than 'confirmed absent'. The only duration figure published anywhere is the 45-day framing of the AI Transformation Intensive, which is a program description and not a contractual commitment. All contract-terms questions escalate.",
    sourcesChecked: [
      ...PAGES_READ_2026_08_10,
      ...LEGAL_PAGES_READ_2026_08_10,
    ],
    checkedAt: "2026-08-10",
    escalate: true,
  },
  {
    id: "engagement-timelines",
    topic:
      "How long an engagement takes, delivery dates, start dates, and availability",
    status: "not-found",
    finding:
      "The only published timing figure is the AI Transformation Intensive running from kickoff to a 12-month roadmap within 45 days, captured in the claim `ai-transformation-intensive-duration` and true only of that named program. No timeline was found for AI Engineering, AI Agents or AI Leadership & Facilitation engagements, and no start-date or availability information appears anywhere. Do not generalise the 45-day figure to any other service.",
    sourcesChecked: PAGES_READ_2026_08_10,
    checkedAt: "2026-08-10",
    escalate: true,
  },
] as const satisfies readonly KnowledgeUnknown[];

/**
 * The id of a recorded gap. Consumers that branch per gap — escalation copy,
 * pre-model screening rules — key on this so the compiler catches a gap they
 * forgot to handle.
 */
export type UnknownId = (typeof unknowns)[number]["id"];

const unknownsById: ReadonlyMap<string, KnowledgeUnknown> = new Map<
  string,
  KnowledgeUnknown
>(unknowns.map((u) => [u.id, u] as const));

export function getUnknown(id: string): KnowledgeUnknown | undefined {
  return unknownsById.get(id);
}

export function allUnknownIds(): readonly string[] {
  return unknowns.map((u) => u.id);
}
