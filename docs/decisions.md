# Architecture Decision Records

Significant architectural decisions only. Day-to-day work belongs in
`engineering-log.md`.

---

## ADR-001 — Use OpenRouter for model access

### Context
The chatbot needs a model. Cadre supplied an **OpenRouter API key only** — no
direct Anthropic API credential.

### Options
1. OpenRouter (OpenAI-compatible gateway)
2. Direct Anthropic API via `@anthropic-ai/sdk`
3. A different provider entirely

### Decision
OpenRouter, base URL `https://openrouter.ai/api/v1`, routing to Anthropic models.

### Why
- It is the credential Cadre actually provided.
- OpenRouter is listed in the brief among Cadre's own model-access partners, so
  it matches how they work rather than fighting it.
- Integrating through OpenRouter directly means **one** path to the models.
  Adding a provider SDK alongside it would be a second path to the same place,
  with more surface to configure and reason about, for no gain here.

### Trade-offs
An OpenAI-compatible surface rather than a first-party SDK, so provider-specific
request features are available only where OpenRouter exposes them. One
additional network hop.

**Framing note:** this is a deliberate integration choice, not an impossibility.
OpenRouter supports Anthropic-style integration and documents migration paths
from SDK-based applications; using it directly is simply the smaller, more
defensible design given the credential we hold.

### Future production approach
If a direct Anthropic key became available, the client wrapper in
`lib/openrouter.ts` is the only file that would change.

---

## ADR-002 — Default to Claude Sonnet 5 over Opus 5

### Context
Both are available via OpenRouter with 1M context. The assessment budget is
**$5 total**.

### Options
1. `anthropic/claude-sonnet-5` — $2 / $10 per 1M
2. `anthropic/claude-opus-5` — $5 / $25 per 1M

### Decision
Sonnet 5 as default, read from `OPENROUTER_MODEL`.

### Why
- The workload is grounded retrieval and disciplined refusal over a small
  curated corpus — not deep multi-step reasoning where Opus separates.
- Opus 5's input rate alone equals the entire budget per million tokens.
- Capability matched to task is a stronger position under questioning than
  defaulting to the largest available model.

### Trade-offs
Possibly lower quality on genuinely hard multi-turn reasoning. Not yet measured
— this decision is **reasoned, not evidenced**, and should be described that way
until the head-to-head exists.

### Future production approach
Run 5–10 hard questions against both, record in `docs/evaluation.md`. Because
the slug is env-driven, switching tiers is a deployment change, not a code
change.

### Superseded
Reverses the initial Opus 5 default, made before the budget constraint surfaced.

---

## ADR-003 — Curated static knowledge instead of vector RAG

### Context
The chatbot needs reliable answers about a small, bounded domain: one
consultancy's services, industries, offerings, and process.

### Options
1. Curated static knowledge, source-attributed
2. Vector database + embeddings
3. Live website retrieval at request time

### Decision
Option 1 — manually curated content from official sources, each entry carrying
the URL or brief reference it came from.

### Why
- The corpus is a handful of pages from a single site. It fits in a prompt.
- **Verifiability is the product's thesis.** A curated set can be audited fact
  by fact against its source; a retrieval pipeline adds a second place answers
  can silently go wrong.
- Lower latency, no embedding pipeline, no second service to deploy or keep
  alive within a 4–6 hour budget.
- Option 3 makes answers non-deterministic and breaks silently when the site
  changes.

### Trade-offs
Knowledge does not stay synchronized with the live site. Updating it requires a
redeploy.

### Future production approach
A content ingestion pipeline with versioning and human review — or retrieval, if
the corpus grows past what a prompt prefix can hold.

---

## ADR-004 — Trusted sources are the brief plus official cadreai.com only

### Context
The brief names six scenarios but supplies source material for two. The bot must
answer usefully without inventing facts about a real business.

### Options
1. Take-home brief only
2. Brief + official cadreai.com pages
3. Brief + site + general knowledge / inference about consultancies

### Decision
Option 2, with a hard requirement that **every stored fact carries its source**.

### Why
- Option 1 under-delivers: the brief explicitly says the scenarios are a
  starting point, that the candidate decides what the bot knows, and that
  internet use is allowed.
- Option 3 is how a support bot invents a price or a compliance claim. Excluded
  outright.
- Source attribution turns "grounded" from a claim into something checkable.

### Verified during this decision
`gocadre.ai` 308-redirects to `cadreai.com` — **cadreai.com is canonical**. The
AI Maturity Index is documented on `/contact` as an eight-pillar framework with
a grade per area. A "Talk to an AI Strategist" path exists.

**Service pricing was not found in the official sources reviewed as of
2026-08-10** — treat it as unsupported and escalate. Deliberately *not* phrased
as "published nowhere": proving absence across a whole site is not something a
handful of page reads establishes, and the weaker claim is the honest one.

This is also a concrete argument for curated claim objects over page dumps. The
strategy page carries a **$30/month figure for company AI-platform licences**.
That is not Cadre service pricing — but dumped into a prompt as raw page text,
it is exactly what a model would surface when asked "what do you charge?"

### Trade-offs
Manual curation is labour, and the result drifts from the live site over time.
Two topics (the portal, and the LLM-selection / data-security approach) remain
unverified at decision time and behave as unknowns until Phase 1 reads them.

### Superseded
Reverses the initial brief-only sourcing rule.

---

## ADR-005 — Prompt caching is an optimization, not a requirement

### Context
OpenRouter passes Anthropic prompt caching through. The initial plan made
caching near-architectural and asserted a cache hit as a verification pass
condition.

### Options
1. Treat caching as a required success criterion
2. Order the prompt for caching, instrument it, but require nothing
3. Defer caching; keep only the prompt ordering, which is free

### Decision
Option 3 — **caching is deferred.** Stable-prefix-first assembly stays, because
that ordering costs nothing and is correct regardless.

### Why
- **It is not in the rubric.** Cadre scores architecture, scope, code quality,
  Claude Code proficiency, and communication. A side optimization that earns no
  marks but invites a question I could answer wrongly is negative expected value.
- **Minimum cacheable prefix varies by model and is not reliably documented for
  the model we're using.** A curated corpus this small may not qualify at all.
- **Telemetry field names differ by surface.** OpenRouter's Chat Completions API
  is OpenAI-shaped; assuming Anthropic-native usage fields would be wrong. Not
  worth being confidently incorrect about in a code deep-dive.
- Option 2 still meant carrying documented specifics I had not verified on the
  path actually in use.

### Trade-offs
No cost saving on repeated turns.

### Amended 2026-08-11 — the original rationale is now stale

The deferral rested partly on "the corpus may be too small to qualify." **That is
no longer true.** Phase 2's assembled stable system prompt measures **29,869
characters, roughly 7,500 tokens** — comfortably above any documented minimum
cacheable prefix. At $2/M input that is about **$0.015 per request**, or roughly
**330 requests on the $5 budget** before output tokens are counted.

So caching is now **technically justified by prompt size**, and the honest
reason for continuing to defer is different from the original one:

**Implementation belongs in Phase 3**, with the transport layer, where the exact
`cache_control` behaviour can be verified on the real request path — including
which usage field names OpenRouter's OpenAI-shaped surface actually returns.
Implementing it in Phase 2 would mean writing caching code with no request to
verify it against, which is how the earlier wrong field names got into these
documents in the first place.

The prompt is already assembled stable-prefix-first and is byte-identical across
builds (verified), so the ordering work caching depends on is done. What remains
is transport, and transport is Phase 3.

### Measured 2026-08-11 — the char/4 estimate was off

Phase 3 implemented and ran it. The real request reports **`prompt_tokens:
10,620`**, not the ~7,500 estimated from `chars / 4`. The tokenizer isn't a
flat 4 characters per token, and `prompt_tokens` also counts the JSON-schema
and wire-format overhead the character count didn't include. None of the
architectural conclusions above change — caching is still justified by size,
just more so than estimated — but the number itself was a guess dressed as a
fact, and the guess was wrong by about 40%. Corrected here rather than silently
edited into the estimate above, per this project's own rule about not
rewriting a superseded claim.

**Live result** (full detail in `docs/engineering-log.md` and
`docs/issues-and-fixes.md` ISSUE-001): the same 10,606-token stable prefix was
read from cache across three separate calls in three separate process
invocations, including one where a different volatile turn notice was appended
after the cache breakpoint — direct confirmation that the notice does not
invalidate the cached prefix, which is the property this design depends on.

### Future production approach
Verify the minimum prefix and the usage field names against current
documentation on the live path rather than carrying assumptions forward — done,
this phase: `usage.prompt_tokens_details.cached_tokens` /
`.cache_write_tokens`, not Anthropic's native field names.

### Superseded
Reverses twice. First the "verify `cache_read_input_tokens` > 0" pass condition;
then the intermediate instrument-but-don't-require position, which still
embedded an unverified 1,024-token figure and Anthropic-native field names.

---

## ADR-006 — Enforce grounding in code, not in the prompt

### Context
The product's thesis is that every answer traces to a source. A system prompt
saying "only use these facts" is an instruction the model may or may not follow —
it is not a guarantee, and nothing detects a violation.

### Options
1. Prompt instruction only — "answer only from the provided knowledge"
2. Prompt instruction plus post-hoc human spot-checking
3. Structured response with source IDs, validated server-side

### Decision
Option 3. Each knowledge entry carries a stable `id`. The model returns:

```ts
{ answer: string,
  disposition: "answered" | "escalate" | "redirect",
  sourceIds: string[] }
```

**Three dispositions, matching the three escalation routes in plan.md Phase 2.**
An earlier draft of this ADR listed only two and was inconsistent with the plan;
`redirect` covers off-topic questions, which are neither answerable nor an
escalation to a human.

Per-disposition rules the server enforces:

| `disposition` | `sourceIds` requirement |
| --- | --- |
| `answered` | **At least one**, and **every id must resolve to a known claim** |
| `escalate` | May be empty |
| `redirect` | May be empty |

An id that does not exist in the knowledge base is a fabricated citation —
structurally valid, semantically a lie — and that response is not delivered
as-is. `disposition: "answered"` with empty `sourceIds` is equally invalid.

### Verified, 2026-08-11
One live request against `anthropic/claude-sonnet-5` through OpenRouter, with
`response_format.type = "json_schema"`, `strict: true`, and
`provider.require_parameters: true`:

- HTTP 200, served by **Amazon Bedrock**, `finish_reason: stop`
- Contract-conforming: all three fields, valid `disposition`, `sourceIds` an
  array of strings, no unexpected properties
- `sourceIds: ["test-claim"]` — resolved to the one id supplied in the fixture

Reproducible via `scripts/verify-structured-output.mjs`.

**Scope of that evidence:** one live request demonstrated that the route serving
this request returned a contract-conforming structured response. It does not
guarantee identical behaviour from every future eligible provider route, and it
says nothing about whether the finished chatbot will *choose* the three
dispositions correctly — Phase 5 behavioural testing establishes that.

`provider.require_parameters: true` is a **hard requirement of the request
wrapper, not an optimisation.** Three of the eight endpoints serving this model
do not advertise `structured_outputs`; without the filter, routing could select
one of them, and unsupported parameters may be ignored rather than rejected. The
live request was served by an endpoint advertising structured-output support,
consistent with the intended routing filter.

### Why
- It converts "every answer is grounded" from a claim into a checkable property.
- Fabricated citations are the specific failure mode that matters here, and this
  catches them mechanically rather than relying on someone noticing.
- It makes `escalate` an explicit, observable state rather than an inferred one —
  which the UI can then present as a deliberate product state.
- Option 2 doesn't scale past the demo and catches nothing at runtime.

### Trade-offs
Adds a validation layer and a failure path to design (what the user sees when
validation fails). Costs some output tokens on every turn. Constrains provider
routing to endpoints supporting the parameter set.

**Carried into Phase 3 — strict validation and token streaming pull against each
other.** OpenRouter can stream structured output as partial JSON, with the
completed stream forming the schema-conforming response. But showing answer
tokens before the whole response is validated weakens the guarantee that an
invalid `sourceId` or `disposition` never reaches the UI — the text is already on
screen by the time validation could reject it. Phase 3 chooses deliberately
between validation-first (non-streaming) and a more complex safe-streaming
design. Given this product's thesis, the current lean is **validation before
display over streaming polish**; decide it explicitly rather than by default.

### Future production approach
Log validation failures — the rate of fabricated citations is a directly useful
quality signal, and would drive both prompt and knowledge-base changes.

---

## ADR-007 — Private GitHub repo with Vercel Git integration from Phase 0

### Context
Two deliverables must exist by submission: a public deployed URL and a GitHub
repo to share. The build window is 4–6 hours.

### Options
1. Local commits throughout, deploy via Vercel CLI, push full history at the end
2. Public GitHub repo from Phase 0 with Vercel Git integration
3. **Private** GitHub repo from Phase 0 with Vercel Git integration

### Decision
Option 3.

### Why
- **Auto-deploy is webhook-driven and needs a connected repo.** Option 1 has no
  webhook, so deploys stay manual — or mean writing and maintaining deploy
  automation during the build, which is time spent on plumbing rather than on
  the escalation boundary.
- **Option 1 concentrates risk at the deadline.** Repo creation, auth, and the
  first push all happen when there is least time to fix them. Both deliverables
  existing from hour one removes that entirely.
- **Private answers the only real objection to option 2** — that commits are
  visible while the work is still rough. Made public, or the interviewer added
  as a collaborator, at submission. The brief asks for a repo "you will share
  with us"; either satisfies it.
- The brief explicitly recommends deploying early, precisely because deployment
  problems are real and are themselves graded.

### Trade-offs
An extra step at submission to open access. Deploy previews are generated for
every push, which is noise if unused.

### Future production approach
Branch protection and PR-based deploys — unnecessary for a solo 4–6 hour build.
