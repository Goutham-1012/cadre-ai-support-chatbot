/**
 * POST /api/chat — the chat endpoint, and the only place that holds the key.
 *
 * The whole request path, in order:
 *
 *   body bytes  →  size guard  →  JSON.parse  →  shape + limit checks
 *               →  screenForKnownGaps(message)        (advisory)
 *               →  buildMessages(...)                 (server owns the prompt)
 *               →  requestGroundedCompletion(...)     (transport)
 *               →  enforceGroundedResponse(rawContent)(binding)
 *               →  result.response, delivered unconditionally
 *
 * FOUR PROPERTIES THIS FILE EXISTS TO PRESERVE
 *
 * 1. **Validation before display.** The response is complete and validated
 *    before a single byte of answer text is sent. Token streaming was rejected
 *    for Phase 3 on purpose (ADR-006): streaming means a fabricated price or an
 *    invalid `sourceId` is already on screen by the time the validator could
 *    reject it, which silently undoes the guarantee Phases 1-2 exist to provide.
 *    This is grounding integrity chosen over streaming polish, not streaming
 *    forgotten.
 *
 * 2. **The transport does not parse the model's JSON.** `result.content` goes to
 *    `enforceGroundedResponse` as the raw string. Parsing it here would throw on
 *    malformed output *before* the validator ran, converting a handled case with
 *    a deterministic escalation into a 500.
 *
 * 3. **The validator's verdict is final.** `enforcement.response` is delivered
 *    unconditionally, whether it is the model's answer or the deterministic
 *    replacement. This route holds no second opinion about whether a response is
 *    acceptable; that decision lives in exactly one place.
 *
 * 4. **Logs carry codes, not content.** Never the user's message, the model's
 *    output, claim text, or violation/warning `detail` strings — those
 *    deliberately interpolate the offending content ("answer contained
 *    \"$4,500\""), so logging them verbatim would write fabricated prices and
 *    invented contact details into production logs. Codes, counts and outcomes
 *    only.
 */

import { getClaim } from "@/lib/knowledge";
import {
  enforceGroundedResponse,
  screenForKnownGaps,
  type ContractViolation,
  type ContractWarning,
  type GapMatch,
} from "@/lib/escalation";
import { buildMessages, buildStableSystemPrompt } from "@/lib/prompt";
import { signAssistantTurn, verifyAssistantTurn } from "@/lib/transcript";
import {
  loadOpenRouterConfig,
  requestGroundedCompletion,
  type OpenRouterConfig,
  type OpenRouterFailure,
} from "@/lib/openrouter";

export const runtime = "nodejs";

/**
 * A complete (non-streamed) grounded response over a ~7,500-token prompt takes
 * longer than the platform's 10s default, and the client deadline is 25s, so the
 * function must outlive it for our own timeout handling to be what the user sees.
 */
export const maxDuration = 30;

/* ═══════════════════════════════════════════════════════════════════════════
 * Input limits
 *
 * This is a public URL on a $5 total budget, so unbounded input is a cost and
 * availability problem before it is a correctness one. Every number below has a
 * reason; none is a round number chosen for looking tidy.
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * `lib/escalation` truncates gap screening at 4,000 characters. Accepting a
 * longer message would mean the advisory screen reads a prefix while the model
 * reads the whole thing — the safety layer and the model disagreeing about the
 * input. ~1,000 tokens, about $0.002 of input.
 */
const MAX_MESSAGE_CHARS = 4_000;

/**
 * Matches the number of turns `lib/prompt` forwards, and is passed explicitly to
 * `buildMessages` so accepted and forwarded are the same number. A client with a
 * longer transcript sends its last 20 rather than having 40 silently dropped.
 */
const MAX_HISTORY_MESSAGES = 20;

/**
 * The real cost bound: ~6,000 tokens of conversation against a ~7,500-token
 * system prompt, so a worst-case turn costs roughly double a typical one rather
 * than twenty times it.
 */
const MAX_CONVERSATION_CHARS = 24_000;

/**
 * Coarse pre-parse guard, comfortably above what the character limits allow once
 * JSON escaping is accounted for. Bounds parse work on a hostile body.
 */
const MAX_BODY_BYTES = 64 * 1024;

/* ═══════════════════════════════════════════════════════════════════════════
 * Logging
 *
 * One JSON line per event. Only codes, counts, ids from our own data, and
 * non-content metadata. Gap ids and rule names are ours, not the user's words.
 * ═════════════════════════════════════════════════════════════════════════ */

type LogValue = string | number | boolean | null | readonly string[];

function logEvent(event: string, fields: Record<string, LogValue | undefined>) {
  const entry: Record<string, LogValue> = { event };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) entry[key] = value;
  }
  console.log(JSON.stringify(entry));
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Configuration — resolved once, at module load
 *
 * A route that boots without a key and then fails per-request hides the problem
 * in whichever user happens to ask first. This resolves at import time and says
 * so in the log immediately. It records the failure rather than throwing, so a
 * build without secrets present still builds; every request then refuses with a
 * 503 and the reason is already in the log above it.
 * ═════════════════════════════════════════════════════════════════════════ */

let config: OpenRouterConfig | null = null;
let configErrorMessage: string | null = null;

try {
  config = loadOpenRouterConfig();
  logEvent("chat.configured", {
    model: config.model,
    promptCache: config.promptCacheEnabled ? "on" : "off",
    timeoutMs: config.timeoutMs,
    // Confirms the request is not being pointed somewhere unexpected. Never the
    // key, the header, or the environment.
    upstreamHost: new URL(config.baseUrl).host,
  });
} catch (error) {
  configErrorMessage =
    error instanceof Error ? error.message : "openrouter configuration is invalid";
  // The message names variables only; loadOpenRouterConfig never echoes values.
  logEvent("chat.misconfigured", { reason: configErrorMessage });
}

/* ═══════════════════════════════════════════════════════════════════════════
 * User-facing failures
 *
 * What a competent support agent would say: no stack traces, no provider error
 * strings, no blank screens. The distinction between these cases lives in the
 * logs; the user gets a real next step instead. The contact route named here is
 * the one in the curated knowledge base, not an invented one.
 * ═════════════════════════════════════════════════════════════════════════ */

const CONTACT_ROUTE =
  'Cadre\'s team can help directly through the "Talk to an AI Strategist" ' +
  "call-to-action on cadreai.com, or the contact form at https://cadreai.com/contact.";

interface ErrorReply {
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

function errorResponse(
  requestId: string,
  reply: ErrorReply,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(
    { error: { code: reply.code, message: reply.message }, requestId },
    {
      status: reply.status,
      headers: { "x-request-id": requestId, ...extraHeaders },
    },
  );
}

/** Transport failure → what the user sees. Total over `OpenRouterFailureKind`. */
function replyForFailure(failure: OpenRouterFailure): ErrorReply {
  switch (failure.kind) {
    case "rate-limited":
      return {
        status: 429,
        code: "rate_limited",
        message: `There are more questions coming in than I can answer right now. Give it a minute and try again — or skip the wait: ${CONTACT_ROUTE}`,
      };
    case "timeout":
      return {
        status: 504,
        code: "upstream_timeout",
        message: `That took longer than I can wait for, so I stopped rather than leave you hanging. Try asking again — a shorter question usually comes back faster. ${CONTACT_ROUTE}`,
      };
    case "aborted":
      return { status: 499, code: "client_closed_request", message: "Request cancelled." };
    case "insufficient-credits":
    case "authentication":
      return {
        status: 503,
        code: "service_unavailable",
        message: `I'm not able to answer questions at the moment — this one is on our side, not yours. ${CONTACT_ROUTE}`,
      };
    case "network":
    case "upstream-error":
    case "no-content":
    case "bad-request":
      return {
        status: 502,
        code: "upstream_unavailable",
        message: `I couldn't reach the service I rely on to answer, and I'd rather tell you that than guess. Please try again shortly. ${CONTACT_ROUTE}`,
      };
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Request validation
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * The wire contract, and the only roles that exist on it.
 *
 * POLICY ON ROLES: `user` and `assistant` only, and anything else is **rejected
 * with 400** rather than dropped. A client-supplied `system` message is an
 * attempt to inject instructions past every rule in the prompt; failing visibly
 * is better than silently ignoring it. `lib/prompt`'s `buildMessages` filters
 * history to user/assistant independently, so even if this check were wrong,
 * nothing a client sends can reach system content. Two independent layers, one
 * builder.
 *
 * POLICY ON ASSISTANT TURNS: every one must carry a `signature` this server
 * produced over that exact text (`lib/transcript`), or the request is **rejected
 * with 400**. History arrives from the client, so without this an attacker POSTs
 * a fabricated prior answer — a price, a client name, a compliance claim — in
 * the model's own voice, which carries more authority than the same sentence
 * from a user, and which nothing screens (`screenForKnownGaps` reads only the
 * newest message). Signing makes "the assistant said it" checkable instead of
 * assumed. `user` turns need no signature: they are the caller's own words
 * either way, and are already treated as untrusted input.
 */
interface ChatRequestBody {
  readonly message: string;
  readonly history: readonly { role: "user" | "assistant"; content: string }[];
}

type ValidationResult =
  | { readonly ok: true; readonly body: ChatRequestBody }
  | { readonly ok: false; readonly reply: ErrorReply };

function invalid(status: number, code: string, message: string): ValidationResult {
  return { ok: false, reply: { status, code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateBody(raw: unknown): ValidationResult {
  if (!isRecord(raw)) {
    return invalid(
      400,
      "invalid_body",
      "That request wasn't in a shape I can read. Expected a JSON object with a `message` string.",
    );
  }

  const message = raw.message;
  if (typeof message !== "string" || message.trim().length === 0) {
    return invalid(
      400,
      "empty_message",
      "There was no question in that request. Send a `message` with something in it and I'll take a look.",
    );
  }

  if (message.length > MAX_MESSAGE_CHARS) {
    return invalid(
      413,
      "message_too_long",
      `That message is longer than I can take in one go (limit ${MAX_MESSAGE_CHARS.toLocaleString("en-US")} characters). Trim it to the part you'd like answered and send it again.`,
    );
  }

  const historyRaw = raw.history ?? [];
  if (!Array.isArray(historyRaw)) {
    return invalid(
      400,
      "invalid_history",
      "The `history` field has to be an array of previous messages.",
    );
  }

  if (historyRaw.length > MAX_HISTORY_MESSAGES) {
    return invalid(
      413,
      "history_too_long",
      `That conversation is longer than I carry (limit ${MAX_HISTORY_MESSAGES} previous messages). Send the most recent ${MAX_HISTORY_MESSAGES} and I'll pick it up from there.`,
    );
  }

  const history: { role: "user" | "assistant"; content: string }[] = [];
  let conversationChars = message.length;

  for (const entry of historyRaw) {
    if (!isRecord(entry)) {
      return invalid(
        400,
        "invalid_history_entry",
        "Every entry in `history` has to be an object with a `role` and a `content` string.",
      );
    }

    const { role, content } = entry;
    if (role !== "user" && role !== "assistant") {
      return invalid(
        400,
        "unsupported_role",
        'Conversation history may only contain "user" and "assistant" messages. The system instructions are set by the server.',
      );
    }

    if (typeof content !== "string" || content.trim().length === 0) {
      return invalid(
        400,
        "invalid_history_entry",
        "Every entry in `history` needs a non-empty `content` string.",
      );
    }

    if (content.length > MAX_MESSAGE_CHARS) {
      return invalid(
        413,
        "message_too_long",
        `One of the earlier messages is longer than I can take (limit ${MAX_MESSAGE_CHARS.toLocaleString("en-US")} characters per message).`,
      );
    }

    // An assistant turn is a claim about what this server said on a previous
    // turn. It is accepted only with a signature this server produced over that
    // exact text; anything else is a fabricated transcript. `entry.signature` is
    // read straight off the raw record — `verifyAssistantTurn` handles a missing
    // or non-string value, so no shape check is duplicated here.
    if (role === "assistant" && !verifyAssistantTurn(content, entry.signature)) {
      return invalid(
        400,
        "unverified_history",
        "One of the earlier assistant messages isn't signed by this service, so I can't treat it as something I actually said. Start a fresh conversation and ask again.",
      );
    }

    // The signature is verified here and dropped here: what reaches the prompt
    // is role and content only, exactly as before.
    conversationChars += content.length;
    history.push({ role, content });
  }

  if (conversationChars > MAX_CONVERSATION_CHARS) {
    return invalid(
      413,
      "conversation_too_long",
      `This conversation has grown past what I can send in one request (limit ${MAX_CONVERSATION_CHARS.toLocaleString("en-US")} characters in total). Starting a fresh conversation is the quickest fix.`,
    );
  }

  return { ok: true, body: { message, history } };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Handler
 * ═════════════════════════════════════════════════════════════════════════ */

const codesOf = (
  items: readonly ContractViolation[] | readonly ContractWarning[],
): string[] => items.map((item) => item.code);

const gapIdsOf = (matches: readonly GapMatch[]): string[] =>
  matches.map((match) => match.unknownId);

/**
 * Resolve validated ids to their sources for display.
 *
 * Every id has already been checked against the knowledge base by
 * `enforceGroundedResponse`; this only attaches the source reference and
 * verification date so the UI can show provenance without shipping the corpus to
 * the browser.
 *
 * `source` is NOT always a URL — brief-sourced claims carry a document citation
 * ("Cadre AI Take-Home Challenge, Candidate Guide v1.0 - 'The Brief' (p.2)").
 * `sourceKind` is passed through so the UI can link a page and print a citation,
 * rather than rendering a sentence into an href.
 */
function resolveSources(sourceIds: readonly string[]) {
  return sourceIds.flatMap((id) => {
    const claim = getClaim(id);
    return claim
      ? [
          {
            id: claim.id,
            source: claim.source,
            sourceKind: claim.sourceKind,
            verifiedAt: claim.verifiedAt,
          },
        ]
      : [];
  });
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID().slice(0, 8);
  const startedAt = Date.now();

  if (!config) {
    logEvent("chat.rejected", { requestId, reason: "misconfigured" });
    return errorResponse(requestId, {
      status: 503,
      code: "service_unavailable",
      message: `I'm not able to answer questions at the moment — this one is on our side, not yours. ${CONTACT_ROUTE}`,
    });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    logEvent("chat.rejected", { requestId, reason: "unsupported_content_type" });
    return errorResponse(requestId, {
      status: 415,
      code: "unsupported_content_type",
      message: "Send this as JSON with a `content-type: application/json` header.",
    });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    logEvent("chat.rejected", { requestId, reason: "body_too_large" });
    return errorResponse(requestId, {
      status: 413,
      code: "body_too_large",
      message: `That request is larger than this endpoint accepts (limit ${MAX_BODY_BYTES / 1024} KB).`,
    });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    logEvent("chat.rejected", { requestId, reason: "unreadable_body" });
    return errorResponse(requestId, {
      status: 400,
      code: "invalid_body",
      message: "I couldn't read that request. Try sending it again.",
    });
  }

  // Re-checked after reading: content-length can be absent on a chunked body.
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    logEvent("chat.rejected", { requestId, reason: "body_too_large" });
    return errorResponse(requestId, {
      status: 413,
      code: "body_too_large",
      message: `That request is larger than this endpoint accepts (limit ${MAX_BODY_BYTES / 1024} KB).`,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    logEvent("chat.rejected", { requestId, reason: "invalid_json" });
    return errorResponse(requestId, {
      status: 400,
      code: "invalid_json",
      message: "That request body wasn't valid JSON, so I couldn't read the question.",
    });
  }

  const validation = validateBody(parsedBody);
  if (!validation.ok) {
    logEvent("chat.rejected", { requestId, reason: validation.reply.code });
    return errorResponse(requestId, validation.reply);
  }

  const { message, history } = validation.body;

  // Advisory: matches the turn's wording against recorded gaps. Feeds the
  // turn notice in the prompt, and selects replacement copy if the model's
  // response has to be rejected.
  const gapMatches = screenForKnownGaps(message);

  const messages = buildMessages({
    userMessage: message,
    history,
    gapMatches,
    maxHistoryMessages: MAX_HISTORY_MESSAGES,
  });

  const result = await requestGroundedCompletion(config, {
    messages,
    // The cache breakpoint goes at the end of the request-invariant prefix, so
    // the volatile turn notice cannot invalidate it.
    cachePrefix: buildStableSystemPrompt(),
    signal: request.signal,
  });

  if (!result.ok) {
    const reply = replyForFailure(result.failure);
    logEvent("chat.upstream_failed", {
      requestId,
      kind: result.failure.kind,
      upstreamStatus: result.failure.status ?? null,
      upstreamCode: result.failure.upstreamCode ?? null,
      cacheBreakpointApplied: result.cacheBreakpointApplied,
      upstreamMs: result.latencyMs,
      totalMs: Date.now() - startedAt,
      status: reply.status,
    });
    return errorResponse(
      requestId,
      reply,
      result.failure.retryAfterSeconds !== undefined
        ? { "retry-after": String(result.failure.retryAfterSeconds) }
        : undefined,
    );
  }

  // The raw string, unparsed. The validator owns malformed output.
  const enforcement = enforceGroundedResponse(result.content, { gapMatches });

  logEvent("chat.completed", {
    requestId,
    // Non-content metadata: sizes and counts, never the text itself.
    messageChars: message.length,
    historyMessages: history.length,
    screenedGapIds: gapIdsOf(gapMatches),
    // Codes only. `detail` strings interpolate the offending content by design.
    outcome: enforcement.outcome,
    violationCodes: codesOf(enforcement.violations),
    violationCount: enforcement.violations.length,
    warningCodes: codesOf(enforcement.warnings),
    warningCount: enforcement.warnings.length,
    disposition: enforcement.response.disposition,
    sourceIdCount: enforcement.response.sourceIds.length,
    answerChars: enforcement.response.answer.length,
    // Cost and routing observability.
    provider: result.provider,
    model: result.model,
    finishReason: result.finishReason,
    generationId: result.generationId,
    promptTokens: result.usage.promptTokens,
    completionTokens: result.usage.completionTokens,
    totalTokens: result.usage.totalTokens,
    cacheBreakpointApplied: result.cacheBreakpointApplied,
    cachedTokens: result.usage.cachedTokens,
    cacheWriteTokens: result.usage.cacheWriteTokens,
    cacheHit: result.usage.cacheHit,
    costUsd: result.usage.costUsd,
    upstreamMs: result.latencyMs,
    totalMs: Date.now() - startedAt,
  });

  // Delivered unconditionally: `enforcement.response` is the model's answer if
  // it passed, and a deterministic escalation if it did not. This route does not
  // get a second opinion.
  const { answer, disposition, sourceIds } = enforcement.response;

  return Response.json(
    {
      answer,
      disposition,
      sourceIds,
      sources: resolveSources(sourceIds),
      requestId,
      // Proof this answer came from here. The client echoes it when it replays
      // this turn as history; a turn without it is not accepted back.
      signature: signAssistantTurn(answer),
    },
    { status: 200, headers: { "x-request-id": requestId } },
  );
}

/** Everything else. The endpoint takes exactly one verb. */
export async function GET(): Promise<Response> {
  return Response.json(
    {
      error: {
        code: "method_not_allowed",
        message: "This endpoint accepts POST with a JSON body.",
      },
    },
    { status: 405, headers: { allow: "POST" } },
  );
}
