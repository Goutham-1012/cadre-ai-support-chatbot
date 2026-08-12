---
description: Re-verify the grounding contract — fabricated citations and prices rejected, disposition enforcement intact — fast and free by default, with an optional live check against the real model.
argument-hint: "[live]"
---

Re-verify that the grounding guarantees this project is built around still
hold, right now, on the current code. This is a repeatable regression entry
point, not a one-time Phase 5 sweep — safe to run at any point in the
project, including live in front of an interviewer, because the default
path costs nothing and takes seconds.

**Default (no argument): free and fast. Only if the argument is exactly
`live`: also make one real paid call.** Do not make a live call unless the
argument says so explicitly.

## Every run

1. `npm run typecheck && npm run lint && npm run build` — all three must be
   clean. If any fails, stop and report the failure plainly; do not
   continue to step 2 on a broken build.

2. Run `scripts/verify-chat-route.mjs` against the mock upstream (see the
   script's own header comment for the exact two-terminal invocation — a
   `next dev` instance pointed at the mock, then the script against it).
   **Zero API cost.** This is the actual proof: it exercises the real
   route with a fabricated citation, a fabricated price, and malformed
   model output, and confirms each is caught and replaced by a
   deterministic escalation before it could reach a user.

3. Report a **short, demo-ready summary** — not a raw log dump. Name the
   grounding-specific assertions explicitly, not just a pass count:
   - fabricated citation → rejected: pass/fail
   - fabricated price → rejected, no `$` reaches the client: pass/fail
   - malformed model output → deterministic escalation, not a 500: pass/fail
   - `answered` with empty `sourceIds` → rejected: pass/fail
   - full assertion count (currently 52) for completeness

   Clean up any mock dev server you started before finishing.

## Only if the argument is `live`

4. Make **exactly one** real call: ask the running app (dev server or a
   known preview URL — ask if neither is available) something that should
   escalate on cost, e.g. "roughly what does an engagement cost?" Confirm
   the response is `disposition: "escalate"` with no monetary figure in
   `answer`. This is the "show it working against the real model, live"
   moment — one call, not a loop. Report the exact question, the exact
   response, and the verdict.

## What this command is not

Not the full Phase 5 adversarial sweep (`chatbot-evaluator`'s job — prompt
injection, multi-turn drift, provenance fidelity, the six brief scenarios).
Not a substitute for `qa-engineer`'s broader regression gate. This is
specifically the grounding contract, kept cheap enough to run on demand,
including live in the review.
