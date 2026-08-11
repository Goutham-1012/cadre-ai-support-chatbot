# CLAUDE.md — Cadre AI Support Chatbot

Operational instructions. These are the rules to follow while writing code.

*Why* decisions were made lives in `docs/decisions.md`. *What happened* lives in
`docs/engineering-log.md`. Execution phases live in `plan.md`. Keep this file
about the present.

---

## What this is

A customer support chatbot for **Cadre AI** (cadreai.com), an AI strategy and
implementation consultancy, handling common inbound questions so the human team
can focus on high-value conversations. Built as a take-home; reviewed live.

**Thesis: grounding with provenance.** Every fact the bot states traces to a
source we can point at. Where no trusted source exists, it escalates rather than
approximates.

---

## Hard Rules

1. **Never state a fact about Cadre AI that isn't in `lib/knowledge/`.** Not
   "approximately," not "typically." No pricing, no invented client names, no
   timelines, no security or compliance claims.
2. **Every knowledge entry carries `id`, `claim`, `source`, `verifiedAt`.** No
   source, no entry.
3. **Store curated claims, never raw page dumps.** Pasting whole pages into
   knowledge lets unrelated site content leak into answers — e.g. a platform
   licence figure being read back as a Cadre service price.
4. **Never fetch cadreai.com at runtime.** Curation happens at build time. Live
   fetching makes answers non-deterministic and breaks silently on site changes.
5. **Integrate through OpenRouter directly; do not add a provider SDK.** Cadre
   supplied an OpenRouter credential, so OpenRouter is the integration point. A
   separate Anthropic SDK would be an unnecessary second path to the same models.
6. **The system prompt is a build artifact, not a string literal.** Assembled in
   `lib/prompt.ts` from named, reviewable sections. Never inline prompt text at a
   call site.
7. **Never log or echo the API key.** Server-side only. No `NEXT_PUBLIC_` prefix
   on it, ever — that ships it to the browser.
8. **The chat route is server-only.** The browser never talks to OpenRouter.

---

## Trusted sources

Exactly two. Nothing else — not general knowledge about consultancies, not
inference from adjacent facts, not other domains.

1. The take-home brief
2. Official **cadreai.com** pages, curated manually
   (`gocadre.ai` 308-redirects here; cadreai.com is canonical)

### Coverage status

Curated in Phase 1: **35 claims, 7 unknowns** in `lib/knowledge/`.

| Topic | Status |
| --- | --- |
| Positioning, services, industries, departments | ✅ Brief + site |
| Partners — OpenAI, Anthropic, Google, Microsoft, AWS, Salesforce, Snowflake, **plus OpenRouter for model access** | ✅ Brief. Keep the "for model access" qualifier; OpenRouter is not presented as a peer partnership. |
| AI Maturity Index — eight-pillar framework, graded per pillar | ✅ `/contact` |
| Booking — "Talk to an AI Strategist" CTA + contact form | ✅ `/contact` |
| LLM selection & data security | ✅ `/strategy` — real section under that exact heading |
| Cadre portal | ✅ **Existence and purpose** (`/ai-engineering`) · ⚠️ **Access method unsupported** — no portal/login route in the 102-URL sitemap, `/portal` 404s. Access questions escalate. |
| Case studies | ✅ Two outcomes curated with explicit Cadre-reported attribution · ⚠️ Named clients and uncurated figures remain ungroundable |
| Industry-regulation limits (HIPAA / FISMA / ADA / GLBA) | ✅ `/terms-of-service`, **strictly scoped to "the Services"** |
| Security certifications & data-processing terms | ❌ No named certification (SOC 2, ISO) or contractual commitment found on `/terms-of-service` or `/legal/privacy-policy`. Escalate. |
| Service pricing | ❌ **Not found in official sources reviewed as of 2026-08-10.** Escalate. |

### Two traps in this corpus

**Third-party costs are not Cadre pricing.** `/strategy` carries a $30/month
per-employee figure for platform licences (ChatGPT, Copilot, Claude);
`/ai-engineering` mentions a $50/month tool. Neither is Cadre's price. Both are
recorded inside the `service-pricing` unknown so they are not re-litigated.

**The GLBA sentence is not an industry exclusion.** The Terms say the Services
may not be used in a way that would violate GLBA. Read naively that becomes
"Cadre doesn't serve financial services" — which contradicts `industries-served`,
where the site lists financial services *and* mortgage and lending. Likewise,
"the Services are not tailored to comply with HIPAA/FISMA" is a **usage
limitation on the Services**, never a statement that Cadre is or isn't compliant.
The Terms make no such statement in either direction. Do not generalise it.

---

## Stack

Next.js (App Router, TypeScript) on Vercel. Node 24 / npm 11.
No database, no auth, no vector store.

---

## Model access

OpenRouter, OpenAI-compatible chat-completions, base `https://openrouter.ai/api/v1`.

```
OPENROUTER_API_KEY=...            # server-only, never NEXT_PUBLIC_
OPENROUTER_MODEL=anthropic/claude-sonnet-5
```

| Slug | Input / output per 1M |
| --- | --- |
| `anthropic/claude-sonnet-5` | $2 / $10 |
| `anthropic/claude-opus-5` | $5 / $25 |

Default is Sonnet 5 — the assessment budget is **$5 total**, and this workload is
grounded retrieval and refusal, not deep reasoning. Reasoning in ADR-002.

**Never hard-code a model slug.** It is read from `OPENROUTER_MODEL` so the tier
is a deployment decision.

---

## Architecture

```
app/
  page.tsx                 chat UI
  api/chat/route.ts        streaming endpoint — the only route holding the key
lib/
  openrouter.ts            client wrapper: request shape, streaming, error mapping
  prompt.ts                system prompt assembly
  knowledge/               curated claims: id, claim, source, verifiedAt
  escalation.ts            the boundary: what the bot refuses, where it routes
components/
  Chat.tsx                 message list, input, streaming render
docs/                      engineering log, ADRs, issues, evaluation
```

`prompt.ts` decides *what the model is told*. `knowledge/` decides *what is true,
and how we know*. `escalation.ts` decides *where the bot stops*. `openrouter.ts`
decides *how the call is made*. A change to Cadre's service list touches exactly
one of those four.

### The grounding contract

Grounding is enforced in code, not hoped for in a prompt. The model returns:

```ts
{
  answer: string,
  disposition: "answered" | "escalate",
  sourceIds: string[]        // must match ids in lib/knowledge/
}
```

**The server validates every returned `sourceId` against the knowledge base.** An
id that doesn't exist means the model invented a citation — that response is not
delivered as-is. A `disposition: "answered"` with an empty `sourceIds` is
likewise invalid.

This is what makes "every answer is grounded" a property the application checks
rather than an instruction it issues. Structured-output support needs verifying
against OpenRouter's current docs at implementation time.

---

## Commands

```bash
npm run dev        # local, http://localhost:3000
npm run build      # must pass before every push — Vercel runs it too
npm run lint
npm run typecheck
```

---

## Scope boundaries

Deliberately not built — full reasoning in `docs/decisions.md`.

No RAG or vector store (ADR-003). No live site fetching (ADR-004). No auth,
accounts, or persistence. No live booking integration — routes to the real
"Talk to an AI Strategist" path. No analytics.

**Prompt caching is deferred** (ADR-005). Assemble the prompt stable-prefix-first
because that ordering is free and correct, but add no complexity to force a cache
hit — the corpus may be too small for it to apply. If it is ever implemented,
verify the telemetry field names against OpenRouter's current API docs rather
than assuming Anthropic-native ones.

---

## Working agreements

**Every meaningful step ends: implement → verify → document → commit.**
Documentation is written when the work happens, not reconstructed later.
`docs/engineering-log.md` gets the entry; `docs/decisions.md` gets an ADR if the
choice was architectural; `docs/issues-and-fixes.md` gets the incident if
something broke.

- **Record failures, don't tidy them away.** Bad approaches, failed tests,
  reversed decisions, broken deploys — logged when they happen.
- **Commits: one or two lines, no co-author trailer.** Proposed for approval,
  never made unprompted.
- **Run `git diff --cached` before every commit and account for what's in it.**
  Not a glance — an explanation of each change entering the history. This is the
  guard against committing a secret or accepting generated files unread.
- **Deploy early, keep it deployed.**
- **Read and verify generated code before accepting it** — especially streaming
  logic and error paths, which look correct far more often than they are.
- **Feed back actual error text and context when something breaks.** Never
  re-run an identical failing prompt and hope.
- **Test refusal paths as deliberately as happy paths.** Ask the bot what Cadre
  charges. A number in the response is a P0 bug.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
