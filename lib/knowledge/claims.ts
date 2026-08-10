import type { KnowledgeClaim } from "./types";

/**
 * Curated claims about Cadre AI.
 *
 * Every entry below was created by fetching and reading the page named in
 * `source`. Nothing here is inferred from a navigation label, a page title, a
 * sibling page, or general knowledge about consultancies.
 *
 * Curation date for this pass: 2026-08-10.
 *
 * Pages read on 2026-08-10 (all loaded successfully):
 *   https://cadreai.com/                            https://cadreai.com/industries
 *   https://cadreai.com/strategy                    https://cadreai.com/departments
 *   https://cadreai.com/contact                     https://cadreai.com/case-studies
 *   https://cadreai.com/about                       https://cadreai.com/sitemap.xml
 *   https://cadreai.com/ai-engineering              https://cadreai.com/ai-transformation-intensive
 *   https://cadreai.com/agents                      https://cadreai.com/leadership-facilitation
 *   https://cadreai.com/terms-of-service            https://cadreai.com/legal/privacy-policy
 *
 * Read and returned HTTP 404: https://cadreai.com/portal (see unknowns.ts).
 *
 * DELIBERATELY EXCLUDED — do not add these back without reading the note:
 *   - The "$30 a month" figure on /strategy. It is the cost of a third-party AI
 *     command-center licence (ChatGPT / Copilot / Claude) per employee, under
 *     Pillar 2. It is NOT what Cadre charges. Recorded as a Cadre price it
 *     would be a fabricated price with real provenance.
 *   - The "$50/month tool" figure on /ai-engineering. Same failure mode: a
 *     rhetorical example of third-party tooling, not a Cadre price.
 *   - Aggregate track-record and third-party research figures ("100+ high-ROI
 *     use cases across 50+ companies", "3x higher success rate", the MIT 90% /
 *     300% statistics). Marketing and client-outcome claims, not checkable
 *     facts about what Cadre does.
 *
 * ON CASE-STUDY FIGURES: representative outcomes ARE curated, attributed to
 * Cadre in the claim text ("Cadre reports that..."). Provenance is not the same
 * as independent verification, and the bot's job is to ground answers
 * faithfully in approved Cadre sources, not to audit Cadre's own marketing.
 * Refusing to repeat a number Cadre publishes about itself would fail to answer
 * a question the source answers. What stays out is what remains ungroundable:
 * client identities and attributable references. See `case-study-outcome-figures`.
 */
export const claims: readonly KnowledgeClaim[] = [
  // ---------------------------------------------------------------------------
  // Positioning
  // ---------------------------------------------------------------------------
  {
    id: "positioning-consultancy",
    claim:
      "Cadre AI is an AI strategy and implementation consultancy that helps businesses move from AI confusion to AI confidence, going department by department to identify high-ROI AI opportunities, build workflows and agents, and train teams so the changes stick.",
    source:
      "Cadre AI Take-Home Challenge, Candidate Guide v1.0 - 'The Brief' section (p.2)",
    sourceKind: "take-home-brief",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "positioning-revenue-and-ebitda-focus",
    claim:
      "Cadre AI describes itself as a consultancy focused on using AI to drive revenue growth and improve EBITDA, helping companies scale with less overhead by identifying the right AI strategy rather than throwing tools at the problem.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "positioning-three-outcomes",
    claim:
      "Cadre AI frames its work around three outcomes for clients: driving revenue, increasing profitability, and elevating employees by removing tedious tasks.",
    source: "https://cadreai.com/",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "This is how Cadre frames its objectives, not a promise of results. Do not restate as an outcome the client will receive.",
  },

  // ---------------------------------------------------------------------------
  // Services
  // ---------------------------------------------------------------------------
  {
    id: "core-services",
    claim:
      "Cadre AI's four core services are AI Strategy, AI Leadership & Facilitation, AI Engineering, and AI Agents.",
    source:
      "Cadre AI Take-Home Challenge, Candidate Guide v1.0 - 'About Cadre AI' table, 'Core services' row (p.2)",
    sourceKind: "take-home-brief",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "service-ai-strategy",
    claim:
      "Cadre AI's AI Strategy service guides businesses from initial uncertainty to measurable business impact, following a four-step approach: discover use cases, survey the landscape, implement solutions, and scale with confidence.",
    source: "https://cadreai.com/strategy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "service-leadership-facilitation",
    claim:
      "Cadre AI's AI Leadership & Facilitation service runs experiential sessions intended to move executives and teams from AI-hesitant to AI-ambitious, using facilitation backed by behavioral science and implementation experience.",
    source: "https://cadreai.com/leadership-facilitation",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "facilitation-session-formats",
    claim:
      "Cadre AI offers its leadership facilitation in four session formats: a 2-Day Leadership Intensive, a 1-Day Workshop, a Half-Day Executive Session, and a 1-Hour Virtual Kickoff.",
    source: "https://cadreai.com/leadership-facilitation",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "medium",
    caution:
      "These are the session formats offered, not a scheduling or delivery commitment, and no price is attached to any of them. Format names transcribed from a rendered list rather than raw markup.",
  },
  {
    id: "service-ai-engineering",
    claim:
      "Cadre AI's AI Engineering service integrates disconnected tools and adds intelligence to repetitive processes, covering automation of repetitive work, connecting systems via APIs across the tech stack, adding AI to workflows, and deploying custom AI agents.",
    source: "https://cadreai.com/ai-engineering",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "service-ai-agents",
    claim:
      "Cadre AI builds AI agents across three tiers: prompts and assistants that automate repeatable tasks, voice agents that handle intake, qualification, support and internal routing, and fully fledged AI agents that plan, act across tools, and run end-to-end processes with guardrails.",
    source: "https://cadreai.com/agents",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "build-versus-buy-approach",
    claim:
      "Cadre AI does not always build custom software: where a client's existing tools have AI features, Cadre helps activate them; where suitable off-the-shelf tools exist, Cadre recommends the best fit; Cadre builds custom solutions only when there is no faster or smarter option.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "works-with-existing-systems",
    claim:
      "Cadre AI works with a client's current tools and systems, starting with a review of the existing tech stack and processes, then identifying where AI can plug in, from workflow automation to agents that connect multiple tools.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },

  // ---------------------------------------------------------------------------
  // The AI Transformation Intensive
  // ---------------------------------------------------------------------------
  {
    id: "ai-transformation-intensive",
    claim:
      "Cadre AI's strategy engagement is called the AI Transformation Intensive and has six components: Kickoff, AI Maturity Index, Full-Day Workshop, Use Case Library, Three-Year Vision, and Twelve-Month Roadmap.",
    source: "https://cadreai.com/ai-transformation-intensive",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "ai-transformation-intensive-duration",
    claim:
      "Cadre AI describes the AI Transformation Intensive as running from kickoff to a 12-month roadmap within 45 days.",
    source: "https://cadreai.com/ai-transformation-intensive",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "medium",
    caution:
      "This is the published description of a named program, not a delivery commitment for any particular client. Do not present it as a guaranteed timeline, and never extend it to other engagements. No price is attached to it anywhere on the site reviewed.",
  },

  // ---------------------------------------------------------------------------
  // AI Maturity Index and the eight-pillar framework
  // ---------------------------------------------------------------------------
  {
    id: "ai-maturity-index",
    claim:
      "The AI Maturity Index scores a company across Cadre AI's eight-pillar framework for AI transformation, producing a grade in each area with clear explanations plus actionable insights on how to improve.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "ai-maturity-index-within-intensive",
    claim:
      "The AI Maturity Index is the second of the six components of Cadre AI's AI Transformation Intensive.",
    source: "https://cadreai.com/ai-transformation-intensive",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "eight-pillars-framework",
    claim:
      "Cadre AI's 8 Pillars of AI Transformation are: (1) build your dedicated AI team, (2) deploy your AI command center, (3) create an AI-first culture shift, (4) connect and enable your tech stack, (5) AI-healthy data assessment, (6) build your framework for AI agent readiness, (7) departmental AI deep dives, and (8) find your 3-year AI vision.",
    source: "https://cadreai.com/strategy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "The Pillar 2 section on this page discusses the cost of third-party AI platform licences. That figure is not Cadre pricing and is not part of this claim.",
  },

  // ---------------------------------------------------------------------------
  // LLM selection and data security
  // ---------------------------------------------------------------------------
  {
    id: "llm-selection-approach",
    claim:
      "Cadre AI helps clients select the right LLM tailored to their use cases rather than committing to a single model by default.",
    source: "https://cadreai.com/strategy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "data-security-approach",
    claim:
      "Under the heading LLM Selection & Data Security, Cadre AI states that it helps clients black-box their data so it is never used to train other models, stop employees from sharing company secrets on personal LLMs, and get the whole team onto secure, compliant AI tools.",
    source: "https://cadreai.com/strategy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "This describes what Cadre helps clients do with their own AI tooling. It is NOT a security guarantee, a compliance certification, a data-processing commitment, or a statement about how Cadre handles data in its own systems. Any question about certifications (SOC 2, ISO, GDPR), contractual data terms, or Cadre's internal security posture must escalate.",
  },

  // ---------------------------------------------------------------------------
  // Cadre portal
  // ---------------------------------------------------------------------------
  {
    id: "cadre-portal",
    claim:
      "Cadre AI provides clients with a centralized portal to track tools, agents, training, and results.",
    source: "https://cadreai.com/ai-engineering",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "The existence and purpose of the portal are stated. How a client signs in or gains access is NOT stated anywhere in the sources reviewed. Access questions must escalate - see the `portal-access` unknown.",
  },

  // ---------------------------------------------------------------------------
  // Who Cadre serves
  // ---------------------------------------------------------------------------
  {
    id: "industries-served",
    claim:
      "Cadre AI lists nine industries it has worked in: professional services, private equity, real estate, financial services, mortgage and lending, construction, retail and e-commerce, manufacturing and logistics, and hospitality.",
    source: "https://cadreai.com/industries",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "This is the published list. An industry not on it is not evidence that Cadre will not work with it - route such questions to a strategist rather than declining on Cadre's behalf.",
  },
  {
    id: "departments-served",
    claim:
      "Cadre AI applies AI across eight business departments: sales, marketing, customer success, executive leadership, finance, operations, technology, and legal.",
    source: "https://cadreai.com/departments",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "client-fit",
    claim:
      "Cadre AI states it works with companies of all sizes and is especially valuable to businesses with manual workflows that get less efficient as they grow, that B2B and B2C services companies often fit this profile, and that it supports private-equity-backed companies looking to expand EBITDA without growing headcount.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "This site wording governs fit questions and is broader than the brief's B2B summary in `client-fit-brief`; both are accurate to their own source and neither supersedes the other. Do not generalise this into 'Cadre serves all B2C industries' - the page says B2B and B2C SERVICES companies often fit the profile, which is narrower.",
  },
  {
    id: "client-fit-brief",
    claim:
      "The take-home brief summarises Cadre AI's audience as B2B companies, listing professional services, private equity, financial services, real estate, construction, manufacturing, and retail, and describes its clients as ranging from lower-middle-market private-equity-backed companies to professional services firms and financial services organisations.",
    source:
      "Cadre AI Take-Home Challenge, Candidate Guide v1.0 - 'The Brief' and 'About Cadre AI' table, 'Who we serve' row (p.2)",
    sourceKind: "take-home-brief",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "This is the brief's summary of the audience. The current site (`client-fit`) is broader and governs fit questions.",
  },

  // ---------------------------------------------------------------------------
  // Partners
  // ---------------------------------------------------------------------------
  {
    id: "key-partners",
    claim:
      "Cadre AI's key partners are OpenAI, Anthropic (Claude), Google, Microsoft, AWS, Salesforce, and Snowflake, plus OpenRouter for model access.",
    source:
      "Cadre AI Take-Home Challenge, Candidate Guide v1.0 - 'About Cadre AI' table, 'Key partners' row (p.2)",
    sourceKind: "take-home-brief",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "The 'for model access' qualifier on OpenRouter is part of the source wording and must be preserved. Do not present OpenRouter as a strategic partnership on par with the other seven.",
  },
  {
    id: "openai-service-partner",
    claim:
      "Cadre AI states that it is an official OpenAI service partner and that it builds enterprise-grade AI command centers.",
    source: "https://cadreai.com/strategy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "medium",
    caution:
      "Self-asserted partner status read on Cadre's own page. The page's additional wording 'one of the first' is marketing framing and is deliberately not part of this claim.",
  },

  // ---------------------------------------------------------------------------
  // Contact and booking
  // ---------------------------------------------------------------------------
  {
    id: "booking-talk-to-strategist",
    claim:
      "The way to book a call with Cadre AI is the 'Talk to an AI Strategist' call-to-action on cadreai.com, or the contact form on the contact page, which asks for full name, email, subject, and message.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
  },
  {
    id: "contact-details",
    claim:
      "Cadre AI's published contact details are the email address hello@gocadre.ai, the phone number (619) 324-3223, and the office address 3580 Carmel Mountain Rd, #150, San Diego, CA 92130.",
    source: "https://cadreai.com/contact",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "The published email uses the gocadre.ai domain, not cadreai.com - that is what the page shows. Phone and address are independently corroborated on https://cadreai.com/terms-of-service and https://cadreai.com/legal/privacy-policy.",
  },

  // ---------------------------------------------------------------------------
  // Proof and people
  // ---------------------------------------------------------------------------
  {
    id: "case-studies-published",
    claim:
      "Cadre AI publishes case studies at https://cadreai.com/case-studies, each labelled with the client's industry but identifying the client as a non-disclosed company rather than by name.",
    source: "https://cadreai.com/case-studies",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "Client identities are not published and must never be named, guessed at, or confirmed. Representative outcomes are curated in `case-study-lead-processing-agent` and `case-study-supplier-automation`; for anything beyond those, point users to the page.",
  },
  {
    id: "case-study-lead-processing-agent",
    claim:
      "Cadre reports that a non-disclosed professional services client saved 45 hours monthly with an AI lead processing agent, processing 1,500+ emails and handling 650+ leads monthly across 5 branches.",
    source: "https://cadreai.com/case-studies",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "Cadre-reported historical case-study result. Do not present as an independently verified result, forecast, guarantee, or expected outcome for another client.",
  },
  {
    id: "case-study-supplier-automation",
    claim:
      "Cadre reports that a non-disclosed manufacturing and logistics client saved 220 hours monthly with AI supplier automation, cutting processing time by 60%.",
    source: "https://cadreai.com/case-studies",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "Cadre-reported historical case-study result. Do not present as an independently verified result, forecast, guarantee, or expected outcome for another client.",
  },
  {
    id: "leadership-ceo",
    claim:
      "Grayson Lafrenz is Cadre AI's Founder and CEO, and the about page lists a leadership team of eight people.",
    source: "https://cadreai.com/about",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "medium",
    caution:
      "Name and title transcribed from rendered page content. Confirm spelling against the page before publishing in customer-facing copy. The remaining seven names were read but deliberately not curated individually - transcription risk on proper nouns outweighs the support value.",
  },

  // ---------------------------------------------------------------------------
  // Legal pages
  //
  // These four claims are scoped tightly to the wording of the Terms and the
  // privacy policy. They are the most easily over-read entries in this corpus:
  // each describes "the Services" as those documents define them, and none is a
  // general statement about Cadre's compliance posture, its consulting work, or
  // any system Cadre builds for a client. Read the `caution` before using them.
  // ---------------------------------------------------------------------------
  {
    id: "terms-industry-specific-regulations",
    claim:
      "Cadre AI's Terms of Service state that the Services are not tailored to comply with industry-specific regulations such as HIPAA (Health Insurance Portability and Accountability Act) and FISMA (Federal Information Security Management Act), or with ADA and WCAG accessibility requirements, and that if your interactions would be subject to such laws you may not use the Services.",
    source: "https://cadreai.com/terms-of-service",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "STRICTLY SCOPED. This is a usage limitation on 'the Services' as defined in the Terms of Service. It is NOT a general statement that Cadre AI is 'not HIPAA compliant', NOT a statement about Cadre's consulting engagements, and NOT a claim about systems Cadre builds for clients. Broadening it in either direction is damaging and unsupported. State it only within the Terms' own framing, cite the Terms, and route any actual regulatory or compliance question to the Cadre team.",
  },
  {
    id: "terms-glba-restriction",
    claim:
      "Cadre AI's Terms of Service state that you may not use the Services in a way that would violate the Gramm-Leach-Bliley Act (GLBA).",
    source: "https://cadreai.com/terms-of-service",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "A restriction on how the Services may be used. It is NOT a statement about Cadre's own GLBA posture, and it does NOT mean Cadre declines financial services clients - the site separately lists financial services and mortgage and lending among the industries Cadre works in (`industries-served`). Do not let this claim contradict that one. Route regulatory questions to the Cadre team.",
  },
  {
    id: "privacy-security-measures",
    claim:
      "Cadre AI's privacy policy states that it implements appropriate technical and organisational measures to protect personal information against unauthorised access, loss, alteration, or disclosure.",
    source: "https://cadreai.com/legal/privacy-policy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "high",
    caution:
      "General safeguard language from the website privacy policy. It names no certification, audit, or standard, and is not a contractual security commitment. Questions about SOC 2, ISO 27001, or contractual data-processing terms still escalate - see the `security-certifications-and-data-terms` unknown.",
  },
  {
    id: "privacy-data-retention",
    claim:
      "Cadre AI's privacy policy states, under its Data Retention heading, that in practice it retains your data for 2 years.",
    source: "https://cadreai.com/legal/privacy-policy",
    sourceKind: "cadreai.com",
    verifiedAt: "2026-08-10",
    confidence: "medium",
    caution:
      "The sentence immediately follows one about personal data processed on the basis of consent, so whether the 2-year period covers all data categories or only consent-based processing is not unambiguous on the page. This is the website privacy policy, not a contractual retention term for client engagement data. Escalate specific retention questions rather than resolving the ambiguity.",
  },
];

/** Fast id lookup for the grounding contract's `sourceIds` validation. */
const claimsById: ReadonlyMap<string, KnowledgeClaim> = new Map<
  string,
  KnowledgeClaim
>(claims.map((c) => [c.id, c] as const));

export function getClaim(id: string): KnowledgeClaim | undefined {
  return claimsById.get(id);
}

/**
 * True only if `id` names a real curated claim. A model-returned `sourceId`
 * that fails this check means the citation was invented.
 */
export function isKnownClaimId(id: string): boolean {
  return claimsById.has(id);
}

export function allClaimIds(): readonly string[] {
  return claims.map((c) => c.id);
}
