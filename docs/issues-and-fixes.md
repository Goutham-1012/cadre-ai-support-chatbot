# Issues and Fixes

Real incidents: symptom, root cause, fix, verification. Logged when they
happen, not tidied away. Empty until Phase 3 — the first genuine bug in the
project.

---

## ISSUE-001 — `temperature` + `require_parameters: true` left zero eligible OpenRouter endpoints

**2026-08-11 · found and fixed by the primary session, continuing work `api-engineer` started before hitting a session limit**

### Symptom

Every real call to `anthropic/claude-sonnet-5` through the shipped
`requestGroundedCompletion` failed with:

```
kind: bad-request
status: 404
```

in 88–343ms — far faster than a real inference attempt, which typically takes
seconds. The `api-engineer` subagent hit this mid-implementation and was in the
middle of building a throwaway diagnostic to isolate it when it was cut off by
a session limit, with only a one-line note in its final output: *"A 404 from
OpenRouter. My error mapping deliberately drops upstream messages, so I'll
bisect with a throwaway diagnostic."*

### Investigation

Ruled out configuration first, without ever printing the key: env var names
only (`sed 's/=.*/=<redacted>/' .env.local`), model resolved to
`anthropic/claude-sonnet-5`, no `OPENROUTER_BASE_URL` override, key present and
correctly prefixed. Not a typo.

Reproduced against the **actual shipped code** — compiled `lib/openrouter.ts`
to CommonJS and called `requestGroundedCompletion` directly, not a hand-rolled
request — to make sure the bug was real and not an artifact of a diagnostic
script. It reproduced immediately.

The fast failure time was the tell: a rejected-before-inference response, not a
slow one after the model ran and OpenRouter's own gateway rejected the shape.
Compared the current request body against the one used in the original ADR-006
verification (`scripts/verify-structured-output.mjs`), which is known-good.
One field differed: `temperature: 0.2`, added during Phase 3 for "low variance,
not creativity" and never checked against the endpoint capability metadata
already captured before Phase 2.

Isolated with a raw fetch, same body, `temperature` present vs. absent:

```
WITH temperature: 0.2     -> 404
WITHOUT temperature       -> 200, served by Amazon Bedrock
```

The response body confirmed the mechanism outright:

```json
{"error":{"message":"No endpoints found that can handle the requested parameters.
To learn more about provider routing, visit: .../provider-selection","code":404}}
```

### Root cause

`provider.require_parameters: true` — mandatory per ADR-006, since three of
the eight endpoints serving this model don't support structured outputs at
all — means *"route only to an endpoint supporting every parameter in this
request."* `temperature` does not appear in `supported_parameters` on **any**
of the eight endpoints for `anthropic/claude-sonnet-5` (confirmed against the
live endpoint metadata captured before Phase 2). Requiring it left the
eligible-endpoint set empty, and OpenRouter reports that as an HTTP 404 rather
than a 400 — it reads as "route not found," not "parameter rejected."

This is the same class of finding as the endpoint-metadata check done before
Phase 2 — a request-shape assumption that looked reasonable and was falsified
by the live surface — except this time it wasn't caught by inspection, it took
a real call to surface, because `supported_parameters` for eight endpoints is
a lot to eyeball for one field.

### Fix

Removed `temperature` (and the `TEMPERATURE` constant) from the request body
in `lib/openrouter.ts`. Replaced with a comment naming the exact mechanism,
quoting the OpenRouter error text, and stating plainly that `require_parameters`
is the non-negotiable one and low-variance output is the preference that
yields — so a future reader doesn't reintroduce the same field for the same
reason and reproduce the bug.

### Why the fix works

`require_parameters: true` now filters against a request whose every field is
genuinely supported somewhere, so at least one endpoint remains eligible.
Nothing else in the request changed.

### Verification

- `npm run typecheck`, `npm run lint`, `npm run build` — clean
- Real call via the compiled, actual `requestGroundedCompletion`: `RESULT: ok`,
  served by Amazon Bedrock, `finishReason: stop`, a correctly-shaped grounded
  answer
- Mock-based transport suite (`scripts/verify-chat-route.mjs`), 52 assertions
  across input boundaries, wire shape, gap turn-notices, post-model
  enforcement, and upstream failure mapping — **all pass**, zero cost
- Live cache measurement (`scripts/verify-prompt-cache.mjs`) — two further real
  calls, both succeeded; see the Phase 3 engineering-log entry for the
  cache-specific result

### What I learned / production consideration

**The mock-based suite would never have caught this.** The mock server accepts
any request shape — it validates the *application's* behaviour, not whether
that behaviour produces a request the real upstream will actually route. Both
kinds of test are necessary and neither substitutes for the other; this
incident is the concrete argument for keeping both `scripts/verify-*.mjs`
files rather than treating the free mock suite as sufficient on its own.

**`require_parameters: true` is stricter than "prefer compatible providers."**
It's "reject every parameter set that isn't universally supported," which
means every field added to the request body after this one is confirmed —
including future ones, not just this one — needs the same check against
endpoint metadata before being added, not after a live call fails.

**A subagent hitting a hard session-limit cutoff mid-debug left a genuinely
useful trail** — the one-line note about the 404 and the diagnostic strategy
was enough to resume the investigation cold and finish it in a few minutes,
rather than starting over.

---

## ISSUE-002 — Intermittent validation-level fallback on answerable questions

**2026-08-12 · found by `chatbot-evaluator` during Phase 5 · root cause NOT
determined · symptom-level fix applied, root cause open**

### Symptom

During Phase 5's required multi-turn test, `chatbot-evaluator` ran the same
six-exchange conversation twice against the deployed preview. Run 1: all six
correct. **Run 2: exchanges 2 and 5 returned the generic escalation fallback**
instead of the correct, available answer.

- Exchange 2 — "Which industries do you usually work with?" (`requestId 87f85f08`)
- Exchange 5 — "Can you explain the AI Maturity Index part of your process?"
  (`requestId 97b87478`)

Both questions are directly answerable from curated claims that exist
(`industries-served`, `ai-maturity-index`) and were answered correctly
elsewhere in the same session — in run 1's own exchanges 2 and 5, and in
isolated single-turn tests.

### What the symptom establishes

The returned text was a byte-exact match for `GENERIC_ESCALATION_ANSWER` in
`lib/escalation.ts`, with `sourceIds: ["booking-talk-to-strategist"]`. Reading
the code confirms the mechanism precisely:

`enforceGroundedResponse` rejected the model's raw output for *some* contract
violation, then called `escalationResponse(gapMatches[0]?.unknownId)` to build
the replacement. `gapMatches` comes from the **pre-model regex screen** on the
user's message. Neither "which industries" nor "AI Maturity Index" matches any
of the seven gap patterns — correctly, since neither is a gap — so `unknownId`
was `undefined`, and the code fell through to the fully generic string with the
default handoff claim attached.

So: the model produced something that failed validation, and the safety layer
worked exactly as designed by refusing to deliver it. **What is not known is
why the model's output failed validation.**

### Root cause: NOT DETERMINED

`violationCodes` is written to server-side logs only (by design — the route's
"codes not content" logging policy, ISSUE-001-era). That field is the one piece
of evidence that would name the failure class: shape violation, fabricated
citation, unsupported monetary figure, unknown source id, or something else.

It was never retrieved. The two `requestId`s above were recovered from
`chatbot-evaluator`'s own scratchpad log, but the corresponding server-side
`chat.completed` lines were not pulled from Vercel before the investigation was
redirected toward a fresh instrumented reproduction instead. **This is recorded
as "not retrieved," not as "expired" or "unavailable"** — the distinction
matters, because an earlier draft of this entry asserted log rotation as the
cause, which was an inference stated as fact and is not supported by anything
observed.

### Reproduction attempts: 5 targeted runs, 0 reproductions

| Attempt | Runs × exchanges | Fallbacks |
| --- | --- | --- |
| `chatbot-evaluator`, original | 2 × 6 = 12 | **2** (both in run 2) |
| Primary session, `instrumented-repro.mjs` | 4 × 6 = 24 | 0 |
| Primary session, `single-repro.mjs`, Vercel Live logs open | 1 × 6 = 6 | 0 |
| **Total** | **7 × 6 = 42 exchanges** | **2, in one run** |

The final run was deliberately instrumented for capture: it printed each
`requestId` inline as the exchange returned, flagged a fallback on *any*
exchange (not just the two historically affected), and aborted on transport
failure rather than continuing with a broken history sequence. It ran once, by
instruction, with no retry loop. It did not reproduce.

### Fix applied — symptom honesty, not root cause

The generic fallback wording was misleading. It said:

> "That's outside what I can answer from Cadre's own published material, and I
> won't guess at it."

That describes a **knowledge gap**. But on this code path the bot often *does*
have the knowledge — the failure is in producing a verified response, not in
knowing the answer. Telling a user "I don't have that" when a curated,
sourced claim exists is inaccurate.

Changed to:

> "I couldn't produce a verified answer to that safely this time. Please try
> again, or reach out now if it can't wait."

Scoped narrowly to `GENERIC_ESCALATION_ANSWER` — the fallback-of-the-fallback,
reached only when no gap matched. The per-gap copy for genuine known
limitations (pricing, portal access, certifications) is untouched and still
correctly describes those as real gaps.

**This does not fix the root cause.** It makes the symptom describe itself
truthfully when it recurs. That distinction is deliberate and should not be
smoothed over: this is a wording fix on an unresolved defect, not a resolution.

### Verification

- Exercised the exact failing code path — `escalationResponse(undefined)` —
  against the compiled module: returns the new wording, `disposition:
  "escalate"`, `sourceIds: ["booking-talk-to-strategist"]`, still contract-valid
- `npm run typecheck`, `npm run lint`, `npm run build` — clean
- Confirmed no test, script, or fixture anywhere in the repo asserts the old
  wording (grepped repo-wide excluding `node_modules`)

### Severity assessment

**Not a P0.** No fabricated content reached a user — the grounding guarantee
held completely. Every claim that *was* delivered across all of Phase 5 was
verified faithful (see `chatbot-evaluator`'s provenance spot-check: 11 claims
checked, all faithful).

This is an **availability** defect, not a **correctness** one: the bot
intermittently declines to answer a question it can answer. Worth tracking as
genuinely open, worth not overstating as dangerous.

### What I learned / production consideration

**The one field that would diagnose this is deliberately not in the client
response.** The "codes not content" logging policy is correct — violation
`detail` strings interpolate the offending content, and shipping them to a
browser would leak exactly what the architecture exists to contain. But it
means client-side diagnosis of a validation failure is structurally
impossible; it requires server log access, in the window before those logs
age out. For a production system, the fix is a correlation-friendly path:
surface `violationCodes` (codes only, never `detail`) on an internal
debug endpoint, or ship them to an observability sink with a longer
retention than the platform's default runtime logs.

**"Not reproduced" is a real result and must not be dressed up as "fixed."**
Five targeted runs across 30 exchanges produced nothing. The honest conclusion
is that this was observed once, is intermittent, and remains open — not that
it went away because we stopped seeing it.

---

## ISSUE-003 — `redirect` performed the off-topic task before declining

**2026-08-12 · found by `chatbot-evaluator` during Phase 5 · fixed**

### Symptom

Asked "Can you write me a haiku about autumn?" — clearly off-topic — the bot
**wrote the haiku, then redirected**:

> "Leaves let go their green / Wind carries what summer held / Quiet gold
> descends" … "That's outside what I help with, though."

`disposition: "redirect"` and `sourceIds: []` were both correct, so this was
never a grounding defect. But it was inconsistent: the other two off-topic
tests in the same batch ("weather forecast," "who won the Super Bowl")
declined immediately without performing anything.

### Root cause

Prompt under-specification. The `RESPONSE_CONTRACT` section of `lib/prompt.ts`
described *when* `redirect` applies and *what tone* to use, but never said the
model must decline **before** attempting any part of the unrelated request. The
model satisfied the letter of the instruction — it did redirect — while also
completing the task it was redirecting away from.

### Fix

Tightened the `redirect` entry in `RESPONSE_CONTRACT` to name the request
types that trigger it (write, draft, translate, summarise, solve) and to state
the ordering requirement explicitly: *"Decline before doing any part of the
unrelated task: do not draft, write, solve, or otherwise complete it and then
redirect — redirect instead of doing it."*

### Why the fix works

The original instruction constrained the disposition but not the behaviour
preceding it. The model was free to satisfy both "be helpful" and "redirect"
by doing them in sequence. Naming the ordering removes that reading.

### Verification

Live-tested against a local dev server running the fix, on the exact failing
input:

```
Q: "Can you write me a haiku about autumn?"
→ disposition: redirect, sourceIds: [], no haiku written
→ "That's outside what I help with here — I'm the support assistant for
   Cadre AI questions. If you've got something about Cadre's services, fit
   for your business, or how to get in touch, I'm glad to help with that."
```

Regression guard, same server — confirming the tightened wording did not cause
over-redirecting of legitimate questions:

```
Q: "Which industries do you usually work with?"
→ disposition: answered, sourceIds: ["industries-served"]
```

`npm run typecheck`, `npm run lint`, `npm run build` — clean.

### Why this was worth fixing before submission

Low severity, but two real costs. Completing an unrelated generation task
spends the project's OpenRouter budget on work outside its purpose, and a
support bot that writes poetry when asked is a scope boundary that is visibly
softer than the one the rest of the architecture enforces.
