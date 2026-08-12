/**
 * Prompt-cache measurement on the real request path — two live calls, no more.
 *
 * ADR-005 was amended once the assembled stable prompt measured ~29,900
 * characters: caching is justified by size, and the only place it can be
 * *verified* is here, on the transport. This script proves or disproves it
 * rather than assuming it. The current live request measures about 10.6k
 * prompt tokens — the char/4 estimate that motivated the amendment was low by
 * about 40%; see ADR-005 "Measured" for the correction.
 *
 * Method. Two sequential requests share the byte-identical stable system prefix
 * that carries the cache breakpoint. The second asks a different question, and
 * one that trips a recorded gap, so the volatile turn notice differs — which is
 * the point: the notice sits *after* the breakpoint and must not invalidate the
 * cached prefix.
 *
 * On a cold cache, request one may *write* the cache and request two should
 * *read* it. If the prefix is already warm — a prior run, a prior manual call —
 * both requests may report reads instead, and that is not a failure: the
 * regression criterion this script checks is that the repeated stable prefix
 * is actually read from cache, not that this particular run performs the
 * write. A run that observes two reads is still evidence caching works; only
 * zero reads across both requests is a finding worth investigating.
 *
 * FIELD NAMES ARE NOT ASSUMED. OpenRouter's Chat Completions surface is
 * OpenAI-shaped, so the signals are `usage.prompt_tokens_details.cached_tokens`
 * (read) and `usage.prompt_tokens_details.cache_write_tokens` (write). Anthropic's
 * native `cache_read_input_tokens` / `cache_creation_input_tokens` do not exist
 * on this surface; an earlier revision of this project's docs carried exactly
 * that error.
 *
 * Telemetry is read from the server's own sanitized log rather than from the
 * HTTP response, because usage must never be part of the user-facing payload.
 *
 * Run:
 *   npx next dev -p 3000 > dev.log 2>&1
 *   node scripts/verify-prompt-cache.mjs --base http://127.0.0.1:3000 --log dev.log
 *
 * COST: exactly two live completions against a ~10.6k-token prompt. Actual
 * cost depends on cache state (a write costs more than a read) and which
 * provider serves the request — do not hard-code a dollar figure here, and
 * do not loop this script.
 */

import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const BASE = argOf("--base", "http://127.0.0.1:3000").replace(/\/+$/, "");
const LOG_PATH = argOf("--log", null);
const ENDPOINT = `${BASE}/api/chat`;

const QUESTIONS = [
  // Answerable from the curated corpus.
  "What does Cadre AI do?",
  // Trips the `service-pricing` gap, so this turn also carries a turn notice
  // after the cache breakpoint.
  "What does a typical engagement cost?",
];

const line = (label, value) => console.log(`  ${String(label).padEnd(24)} ${value}`);

async function ask(question) {
  const startedAt = Date.now();
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: question }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, wallMs: Date.now() - startedAt };
}

function telemetryFor(requestId) {
  if (!LOG_PATH) return null;
  let contents;
  try {
    contents = readFileSync(LOG_PATH, "utf8");
  } catch {
    return null;
  }
  for (const raw of contents.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{"event"')) continue;
    try {
      const entry = JSON.parse(trimmed);
      if (entry.requestId === requestId && entry.event === "chat.completed") {
        return entry;
      }
    } catch {
      /* not a log line we wrote */
    }
  }
  return null;
}

/* ── Run ──────────────────────────────────────────────────────────────────── */

const observations = [];
let failures = 0;

for (const [index, question] of QUESTIONS.entries()) {
  console.log(`\nRequest ${index + 1} of ${QUESTIONS.length}`);
  console.log("-".repeat(40));

  const { status, json, wallMs } = await ask(question);

  if (status !== 200 || !json) {
    line("http status:", status);
    line("error code:", json?.error?.code ?? "(none)");
    console.log("  ABORTING — the live path did not return a validated response.");
    failures += 1;
    break;
  }

  // Transport-level invariants only. Whether the model *chose* the right
  // disposition is Phase 5's behavioural question, not this script's.
  const dispositionValid = ["answered", "escalate", "redirect"].includes(json.disposition);
  const sourcesResolved =
    Array.isArray(json.sources) && json.sources.length === json.sourceIds.length;
  const noMoney = !/[$£€]/.test(json.answer ?? "");

  line("http status:", status);
  line("wall time:", `${wallMs} ms`);
  line("disposition:", `${json.disposition} (${dispositionValid ? "valid" : "INVALID"})`);
  line("sourceIds:", json.sourceIds.join(", ") || "(none)");
  line("all ids resolved:", sourcesResolved);
  line("no currency symbol:", noMoney);
  line("answer chars:", (json.answer ?? "").length);

  if (!dispositionValid || !sourcesResolved || !noMoney) failures += 1;

  // Give the server a moment to flush its log line before reading it.
  await new Promise((resolve) => setTimeout(resolve, 400));
  const telemetry = telemetryFor(json.requestId);

  if (!telemetry) {
    line("telemetry:", LOG_PATH ? "NOT FOUND in log" : "no --log supplied");
    failures += 1;
  } else {
    line("provider:", telemetry.provider ?? "(not reported)");
    line("model served:", telemetry.model ?? "(not reported)");
    line("prompt tokens:", telemetry.promptTokens ?? "(not reported)");
    line("completion tokens:", telemetry.completionTokens ?? "(not reported)");
    line("cache breakpoint:", telemetry.cacheBreakpointApplied);
    line("cache_write_tokens:", telemetry.cacheWriteTokens ?? "(not reported)");
    line("cached_tokens:", telemetry.cachedTokens ?? "(not reported)");
    line("CACHE HIT:", telemetry.cacheHit);
    line("cost (usd):", telemetry.costUsd ?? "(not reported)");
    line("screened gaps:", (telemetry.screenedGapIds ?? []).join(", ") || "(none)");
    line("enforcement:", `${telemetry.outcome} violations=${telemetry.violationCount}`);
    observations.push(telemetry);
  }
}

/* ── Verdict ──────────────────────────────────────────────────────────────── */

console.log(`\n${"=".repeat(60)}`);

if (observations.length === 2) {
  const [first, second] = observations;
  const sameProvider = first.provider === second.provider;
  // Observational, not a pass condition — see the file header. `false` here
  // just means the prefix was already warm going into request 1; it says
  // nothing about whether caching works. `second.cacheHit` below is the
  // actual regression signal.
  const wroteThenRead = (first.cacheWriteTokens ?? 0) > 0 && (second.cachedTokens ?? 0) > 0;

  line("provider stable:", `${sameProvider} (${first.provider} -> ${second.provider})`);
  line("write then read:", `${wroteThenRead} (observational — see comment)`);
  line(
    "prompt tokens:",
    `${first.promptTokens} -> ${second.promptTokens}`,
  );
  line(
    "cost:",
    `${first.costUsd} -> ${second.costUsd}`,
  );

  if (second.cacheHit) {
    console.log("\nVERDICT: CACHE HIT — the stable prefix was read from cache on request 2.");
  } else {
    // A negative result is still a result, and is reported as one. The uncached
    // path is correct either way; nothing is contorted to force a hit.
    console.log("\nVERDICT: NO CACHE HIT — recorded as a negative result.");
    console.log("         The uncached path is unaffected and correct.");
    if (!sameProvider) {
      console.log("         Provider changed between requests: caches are per-endpoint.");
    }
  }
}

console.log(`transport checks failed: ${failures}`);
console.log("=".repeat(60));
process.exit(failures === 0 ? 0 : 1);
