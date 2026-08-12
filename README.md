# Cadre AI Support Chatbot

A customer support chatbot for **Cadre AI** ([cadreai.com](https://cadreai.com)),
an AI strategy and implementation consultancy. It answers common inbound
questions — what Cadre does, which industries it serves, how to book a call,
what the AI Maturity Index is — so the human team can spend its time on
high-value conversations.

Built as a take-home. **Live:** production URL after merge; preview deployments
build from `feature/mvp-chatbot`.

---

## The thesis: grounding with provenance

Every fact the bot states traces to a source you can open and check. Where no
trusted source exists, it escalates to a human rather than approximating.

A support bot for a real consultancy that improvises a price, a security
posture, or a client outcome does active damage — the human team then has to
walk it back. So this build resolves in favour of **declining precisely** over
**answering plausibly**, and enforces that in code rather than hoping for it in
a prompt.

**Trusted sources are exactly two:** the take-home brief, and official
cadreai.com pages curated manually. Nothing else — not general knowledge about
consultancies, not inference from adjacent facts.

Curated corpus: **35 claims, 7 recorded gaps**, each claim carrying `id`,
`claim`, `source`, `verifiedAt`, and a `caution` where it could be over-read.

---

## How grounding is enforced

The model doesn't return prose. It returns a structured response, validated
server-side before anything reaches the browser:

```ts
{
  answer: string,
  disposition: "answered" | "escalate" | "redirect",
  sourceIds: string[]        // must resolve to real ids in lib/knowledge/
}
```

| `disposition` | `sourceIds` | Meaning |
| --- | --- | --- |
| `answered` | ≥ 1, all resolving to real claims | Grounded in curated knowledge |
| `escalate` | may be empty | No trusted source covers it — route to a human |
| `redirect` | may be empty | Off-topic |

`lib/escalation.ts` runs **15 blocking checks** on every response — fabricated
citation, `answered` with no sources, unsourced monetary figure, invented URL,
invented contact details, unsourced regulatory reference, malformed JSON, and
more. A response failing any of them is **replaced** with a deterministic
escalation, not delivered.

That's what makes "every answer is grounded" a property the application
*checks* rather than an instruction it *issues*.

---

## Architecture

```
app/
  page.tsx                 chat UI
  api/chat/route.ts        the only route holding the API key
lib/
  knowledge/               curated claims + recorded gaps — what is true, and how we know
  prompt.ts                system prompt assembly — what the model is told
  escalation.ts            the boundary — where the bot stops, and response validation
  openrouter.ts            transport — how the call is made
components/chat/           message list, input, disposition-aware rendering
scripts/verify-*.mjs       repeatable verification harnesses
docs/                      decisions, engineering log, issues, evaluation
```

Four files own four separate concerns. A change to Cadre's service list touches
exactly one of them.

**Stack:** Next.js 16 (App Router, TypeScript), Tailwind, deployed on Vercel.
No database, no auth, no vector store.

---

## Setup

```bash
npm install
cp .env.example .env.local     # then fill in the real key
npm run dev                    # http://localhost:3000
```

Environment variables — **server-side only**, never `NEXT_PUBLIC_` prefixed:

```
OPENROUTER_API_KEY=your_openrouter_api_key
OPENROUTER_MODEL=anthropic/claude-sonnet-5
```

The browser never talks to OpenRouter. `app/api/chat/route.ts` is the only
place the key exists.

### Commands

```bash
npm run dev         # local dev server
npm run build       # production build — must pass before every push
npm run lint
npm run typecheck
```

### Verification harnesses

```bash
# 52 assertions against a mock upstream — zero API cost
#   (see the script header for the two-terminal invocation)
node scripts/verify-chat-route.mjs --base http://127.0.0.1:3001 --mock-port 4010

# ADR-006 contract check — one live call
node --env-file=.env.local scripts/verify-structured-output.mjs

# Prompt-cache measurement — two live calls
node scripts/verify-prompt-cache.mjs --base http://127.0.0.1:3000 --log dev.log
```

There's also a `/verify-grounding` Claude Code command that runs the free
regression path on demand.

---

## Key decisions

Full reasoning in **[docs/decisions.md](docs/decisions.md)** — this is the
short version.

**No RAG or vector store** (ADR-003). The corpus is a handful of curated pages
from one site; it fits in a prompt. A vector DB would add an embedding
pipeline, a retrieval failure mode, and a second deploy target — and would make
grounding *harder* to verify, not easier, since retrieval becomes another place
answers can silently go wrong. Verifiability is the whole point.

**Validation-first, not streamed** (ADR-006). Responses are complete and
validated before a single byte reaches the browser. Streaming would put a
fabricated price or an invalid citation on screen *before* the validator could
reject it — silently undoing the guarantee the rest of the architecture
provides. This is grounding integrity chosen over streaming polish, not
streaming forgotten.

**OpenRouter, no provider SDK** (ADR-001). Cadre supplied an OpenRouter
credential, and OpenRouter is among Cadre's own listed model-access partners.
Integrating directly keeps one path to the models instead of two.

**Sonnet 5, env-configurable** (ADR-002). The assessment budget is $5 total;
this workload is grounded retrieval and refusal, not deep reasoning. The slug
lives in `OPENROUTER_MODEL`, so the tier is a deployment decision, not a code
change.

**`provider.require_parameters: true` is mandatory, not an optimisation.**
Three of the eight OpenRouter endpoints serving this model don't support
structured outputs. Without the filter, routing could select one and the schema
would go unenforced. (This also caused a real bug — see ISSUE-001.)

---

## Known limitations

Honest list. Full detail in
**[docs/issues-and-fixes.md](docs/issues-and-fixes.md)** and
**[docs/evaluation.md](docs/evaluation.md)**.

**Intermittent validation fallback — open, root cause not determined
(ISSUE-002).** In one multi-turn test run, two answerable questions returned
the generic escalation instead of their correct sourced answers. The safety
layer worked — nothing false reached the user — but the bot declined a question
it could answer. **Not reproduced** in 5 targeted attempts across 30 subsequent
exchanges, and the server-side violation codes that would name the failure
class were never retrieved. Documented as open, not fixed. The fallback wording
was corrected so a recurrence describes itself truthfully rather than posing as
a knowledge gap.

**Intermittent upstream `502`s.** Observed twice across the project, both
self-resolving on retry. The route maps them to a clear user-facing message
with a working retry. Root cause not established — no server-side telemetry
retained long enough to diagnose.

**Escalations can carry sources.** `escalate` responses often cite the booking
claim, so "has sources" does *not* mean "answered." The UI branches on the
literal `disposition` field. Any future consumer must do the same.

**Not built, deliberately:** auth, accounts, conversation persistence, live
booking integration (routes to the real "Talk to an AI Strategist" path
instead), analytics, and streaming.

**Knowledge is curated at build time** and does not track live site changes.
Every claim carries its source URL and verification date so it can be
re-checked.

---

## Documentation

| File | What's in it |
| --- | --- |
| [docs/decisions.md](docs/decisions.md) | ADRs — why each architectural choice was made, including reversals |
| [docs/engineering-log.md](docs/engineering-log.md) | Chronological build record, phase by phase, including mistakes |
| [docs/issues-and-fixes.md](docs/issues-and-fixes.md) | Real incidents: symptom, root cause, fix, verification |
| [docs/evaluation.md](docs/evaluation.md) | Phase 5 adversarial test results |
| [CLAUDE.md](CLAUDE.md) | Operational rules for AI-assisted development on this repo |
| [plan.md](plan.md) | Execution phases and scope boundaries |
