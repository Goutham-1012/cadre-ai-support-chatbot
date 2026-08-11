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
