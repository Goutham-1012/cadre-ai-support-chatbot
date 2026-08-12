/**
 * The OpenRouter transport: how the call is made, and nothing else.
 *
 * Scope, deliberately narrow. `lib/knowledge` decides what is true, `lib/prompt`
 * decides what the model is told, `lib/escalation` decides where the bot stops
 * and validates what comes back. This module owns exactly three things: the
 * request shape, the mapping of every network outcome onto a closed set of
 * failure kinds, and the extraction of sanitized usage telemetry.
 *
 * THREE RULES THIS FILE FOLLOWS
 *
 * 1. It never parses the model's JSON. `message.content` is returned as the raw
 *    string it arrived as. `enforceGroundedResponse` accepts a raw string and
 *    turns malformed output into a `not-json` violation with a safe replacement
 *    answer; parsing here would throw first and convert a handled case into a
 *    500. Reading `choices[0].message.content` out of the *envelope* is not the
 *    same thing as parsing the model's payload, and is unavoidable.
 *
 * 2. It never restates the response contract. The schema sent to the model is
 *    imported from `lib/escalation`, so the schema and the validator applied to
 *    the reply cannot drift apart.
 *
 * 3. It never logs, and never throws across the boundary. Every outcome —
 *    HTTP error, timeout, socket failure, empty body — comes back as a typed
 *    result the caller switches on exhaustively. Logging belongs to the route,
 *    which is the only place that knows what is safe to record.
 *
 * `provider.require_parameters: true` is a hard requirement, not a tuning knob:
 * three of the eight endpoints serving `anthropic/claude-sonnet-5` do not
 * advertise `structured_outputs`, and an unsupported parameter may be ignored
 * rather than rejected. Removing it silently un-grounds the product (ADR-006).
 */

import { GROUNDED_RESPONSE_JSON_SCHEMA } from "./escalation";
import type { ChatMessage } from "./prompt";

/* ═══════════════════════════════════════════════════════════════════════════
 * Configuration
 * ═════════════════════════════════════════════════════════════════════════ */

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "anthropic/claude-sonnet-5";

/**
 * Below the platform's function ceiling (`maxDuration = 30` on the route), so a
 * slow upstream produces our own controlled timeout response rather than the
 * host killing the invocation and returning an opaque platform error page.
 */
const DEFAULT_TIMEOUT_MS = 25_000;

/**
 * The contract asks for a few short sentences plus a small JSON envelope. 1024
 * caps the worst case at about one cent of output while leaving generous room —
 * a truncated response would fail validation and cost a turn.
 */
const MAX_OUTPUT_TOKENS = 1024;

/**
 * No `temperature`. This was tried and reverted — do not re-add it.
 *
 * `provider.require_parameters: true` means "route only to endpoints
 * supporting every parameter in this request," and `temperature` does not
 * appear in `supported_parameters` on any of the eight endpoints serving
 * `anthropic/claude-sonnet-5` (confirmed against the live endpoint metadata
 * and reproduced with a real request). Sending both together leaves zero
 * eligible endpoints, and OpenRouter returns it as an HTTP 404 — "No
 * endpoints found that can handle the requested parameters" — not a 400, so
 * it reads as a routing failure rather than a rejected parameter.
 *
 * `require_parameters: true` is the non-negotiable one (ADR-006: an
 * unsupported parameter may be silently ignored rather than rejected, which
 * would mean structured output isn't actually enforced). Low-variance output
 * is a preference, not a contract requirement, so it is the one that yields.
 */

export class OpenRouterConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenRouterConfigError";
  }
}

export interface OpenRouterConfig {
  /** Server-side only. Never logged, never returned, never serialized. */
  readonly apiKey: string;
  readonly model: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly promptCacheEnabled: boolean;
}

type Env = Record<string, string | undefined>;

function readBaseUrl(env: Env): string {
  const raw = env.OPENROUTER_BASE_URL?.trim();
  if (!raw) return DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new OpenRouterConfigError(
      "OPENROUTER_BASE_URL is not a valid absolute URL",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new OpenRouterConfigError(
      "OPENROUTER_BASE_URL must use http or https",
    );
  }
  return raw.replace(/\/+$/, "");
}

function readTimeoutMs(env: Env): number {
  const raw = env.OPENROUTER_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1_000 || parsed > 120_000) {
    throw new OpenRouterConfigError(
      "OPENROUTER_TIMEOUT_MS must be a whole number of milliseconds between 1000 and 120000",
    );
  }
  return parsed;
}

/**
 * The kill switch for prompt caching. If caching ever degrades provider routing
 * or stops paying for itself, it is turned off by an environment variable rather
 * than by an emergency code change — the uncached path stays correct either way.
 */
function readPromptCacheEnabled(env: Env): boolean {
  const raw = env.OPENROUTER_PROMPT_CACHE?.trim().toLowerCase();
  if (!raw || raw === "on") return true;
  if (raw === "off") return false;
  throw new OpenRouterConfigError(
    'OPENROUTER_PROMPT_CACHE must be "on" or "off" when set',
  );
}

/**
 * Read and validate configuration, or throw with a message that names the
 * variable and never its value.
 *
 * Called once at route-module load so a misconfigured deployment announces
 * itself immediately instead of on a user's first question.
 */
export function loadOpenRouterConfig(
  env: Env = process.env as Env,
): OpenRouterConfig {
  // A key with this prefix is compiled into the browser bundle by Next. If one
  // ever appears, fail loudly rather than let it ship.
  if (env.NEXT_PUBLIC_OPENROUTER_API_KEY) {
    throw new OpenRouterConfigError(
      "NEXT_PUBLIC_OPENROUTER_API_KEY is set. That prefix exposes the key to the browser; use OPENROUTER_API_KEY and rotate the exposed credential",
    );
  }

  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new OpenRouterConfigError(
      "OPENROUTER_API_KEY is missing. The chat route cannot serve any request without it",
    );
  }

  return {
    apiKey,
    model: env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL,
    baseUrl: readBaseUrl(env),
    timeoutMs: readTimeoutMs(env),
    promptCacheEnabled: readPromptCacheEnabled(env),
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Result types
 * ═════════════════════════════════════════════════════════════════════════ */

export type OpenRouterFailureKind =
  /** Our own deadline fired before the upstream answered. */
  | "timeout"
  /** The caller went away — usually the browser tab closed mid-request. */
  | "aborted"
  /** DNS, TLS, socket, or an unreadable body. */
  | "network"
  /** HTTP 429, or an upstream rate-limit error code. */
  | "rate-limited"
  /** HTTP 402. Distinct because the fix is topping up, not retrying. */
  | "insufficient-credits"
  /** HTTP 401/403. A key problem, not a user problem. */
  | "authentication"
  /** HTTP 400/404/422 — our request was wrong. Always our bug. */
  | "bad-request"
  /** HTTP 5xx, or an error object in an otherwise-200 body. */
  | "upstream-error"
  /** 200 with no usable assistant content. Nothing to validate. */
  | "no-content";

export interface OpenRouterFailure {
  readonly kind: OpenRouterFailureKind;
  readonly status?: number;
  /**
   * The upstream's own error *code* where it supplies one. Never the upstream
   * message: provider error strings can quote back the request, which would put
   * user text into logs.
   */
  readonly upstreamCode?: string;
  readonly retryAfterSeconds?: number;
}

/** Token, cost and cache telemetry. Contains no content and no secrets. */
export interface OpenRouterUsage {
  readonly promptTokens: number | null;
  readonly completionTokens: number | null;
  readonly totalTokens: number | null;
  /**
   * Prompt tokens *read* from cache — `usage.prompt_tokens_details.cached_tokens`
   * on OpenRouter's OpenAI-shaped surface. Not Anthropic's
   * `cache_read_input_tokens`, which does not exist here.
   */
  readonly cachedTokens: number | null;
  /** Prompt tokens *written* to cache — `prompt_tokens_details.cache_write_tokens`. */
  readonly cacheWriteTokens: number | null;
  /** `usage.cost`, in USD, where the response reports it. */
  readonly costUsd: number | null;
  /** True only on evidence: tokens were actually read from cache. */
  readonly cacheHit: boolean;
}

interface OpenRouterResultBase {
  readonly latencyMs: number;
  /** Whether a cache breakpoint was actually placed on this request. */
  readonly cacheBreakpointApplied: boolean;
}

export interface OpenRouterSuccess extends OpenRouterResultBase {
  readonly ok: true;
  /** Raw `message.content`. Not parsed here — that is the validator's job. */
  readonly content: string;
  readonly finishReason: string | null;
  /** Opaque generation id, for correlating with OpenRouter's activity log. */
  readonly generationId: string | null;
  readonly provider: string | null;
  readonly model: string | null;
  readonly usage: OpenRouterUsage;
}

export interface OpenRouterFailureResult extends OpenRouterResultBase {
  readonly ok: false;
  readonly failure: OpenRouterFailure;
}

export type OpenRouterResult = OpenRouterSuccess | OpenRouterFailureResult;

/* ═══════════════════════════════════════════════════════════════════════════
 * Request assembly
 * ═════════════════════════════════════════════════════════════════════════ */

interface WireTextBlock {
  readonly type: "text";
  readonly text: string;
  readonly cache_control?: { readonly type: "ephemeral" };
}

interface WireMessage {
  readonly role: ChatMessage["role"];
  readonly content: string | readonly WireTextBlock[];
}

export interface GroundedCompletionRequest {
  /** Built by `lib/prompt`'s `buildMessages`. Never assembled here. */
  readonly messages: readonly ChatMessage[];
  /**
   * The exact request-invariant prefix of the system message
   * (`buildStableSystemPrompt()`). The cache breakpoint is placed at its end, so
   * the volatile turn notice sits outside the cached block and a turn-specific
   * notice cannot invalidate the ~7,500-token prefix.
   *
   * Omit to send an uncached request.
   */
  readonly cachePrefix?: string;
  /** Caller's cancellation — typically the inbound request's signal. */
  readonly signal?: AbortSignal;
}

/**
 * Split the system message at the stable prefix and mark the first half
 * cacheable.
 *
 * Anthropic models on OpenRouter require an explicit `cache_control` breakpoint
 * on a content block; there is no implicit caching for them. The boundary is
 * derived from the prefix the caller passes rather than recomputed here, so this
 * cannot drift from `lib/prompt`. If the system message does not start with the
 * given prefix, the message is sent unchanged as a plain string — a failed
 * assumption costs a cache hit, never a wrong request.
 */
function buildWireMessages(
  messages: readonly ChatMessage[],
  cachePrefix: string | undefined,
): { messages: WireMessage[]; cacheBreakpointApplied: boolean } {
  let applied = false;

  const wire = messages.map<WireMessage>((message) => {
    const cacheable =
      !applied &&
      message.role === "system" &&
      typeof cachePrefix === "string" &&
      cachePrefix.length > 0 &&
      message.content.startsWith(cachePrefix);

    if (!cacheable) return { role: message.role, content: message.content };

    applied = true;
    const remainder = message.content.slice(cachePrefix.length);
    const blocks: WireTextBlock[] = [
      { type: "text", text: cachePrefix, cache_control: { type: "ephemeral" } },
    ];
    if (remainder.trim().length > 0) {
      blocks.push({ type: "text", text: remainder });
    }
    return { role: message.role, content: blocks };
  });

  return { messages: wire, cacheBreakpointApplied: applied };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Response reading
 * ═════════════════════════════════════════════════════════════════════════ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readUsage(payload: Record<string, unknown>): OpenRouterUsage {
  const usage = isRecord(payload.usage) ? payload.usage : {};
  const details = isRecord(usage.prompt_tokens_details)
    ? usage.prompt_tokens_details
    : {};

  const cachedTokens = numberOrNull(details.cached_tokens);

  return {
    promptTokens: numberOrNull(usage.prompt_tokens),
    completionTokens: numberOrNull(usage.completion_tokens),
    totalTokens: numberOrNull(usage.total_tokens),
    cachedTokens,
    cacheWriteTokens: numberOrNull(details.cache_write_tokens),
    costUsd: numberOrNull(usage.cost),
    cacheHit: (cachedTokens ?? 0) > 0,
  };
}

/**
 * Pull the assistant's raw text out of the envelope.
 *
 * Some providers return `content` as an array of parts rather than a string.
 * Concatenating the text parts normalises the *transport* envelope; it does not
 * interpret what the model said.
 */
function readContent(payload: Record<string, unknown>): string | null {
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;

  const first = choices[0];
  if (!isRecord(first) || !isRecord(first.message)) return null;

  const content = first.message.content;
  if (typeof content === "string") return content.length > 0 ? content : null;

  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        isRecord(part) && typeof part.text === "string" ? part.text : "",
      )
      .join("");
    return text.length > 0 ? text : null;
  }

  return null;
}

function readFinishReason(payload: Record<string, unknown>): string | null {
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0];
  return isRecord(first) ? stringOrNull(first.finish_reason) : null;
}

/** Upstream error *code* only. The message is deliberately discarded. */
function readUpstreamCode(payload: unknown): string | undefined {
  if (!isRecord(payload) || !isRecord(payload.error)) return undefined;
  const code = payload.error.code;
  if (typeof code === "number") return String(code);
  if (typeof code === "string" && code.length > 0 && code.length <= 64) {
    return code;
  }
  return undefined;
}

function kindForStatus(status: number): OpenRouterFailureKind {
  if (status === 429) return "rate-limited";
  if (status === 402) return "insufficient-credits";
  if (status === 401 || status === 403) return "authentication";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "upstream-error";
  return "bad-request";
}

function readRetryAfter(headers: Headers): number | undefined {
  const raw = headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw.trim());
  if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 3_600) {
    return Math.ceil(seconds);
  }
  return undefined;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * The call
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * One chat completion, constrained to the ADR-006 grounding contract.
 *
 * Returns a result rather than throwing, so the caller's error mapping is a
 * total switch over `OpenRouterFailureKind` that the compiler checks. The
 * returned `content` is raw and unvalidated; it must be passed to
 * `enforceGroundedResponse` before any part of it reaches a user.
 */
export async function requestGroundedCompletion(
  config: OpenRouterConfig,
  request: GroundedCompletionRequest,
): Promise<OpenRouterResult> {
  const { messages, cacheBreakpointApplied } = buildWireMessages(
    request.messages,
    config.promptCacheEnabled ? request.cachePrefix : undefined,
  );

  const body = {
    model: config.model,
    // Not an optimisation. See the file header and ADR-006.
    provider: { require_parameters: true },
    messages,
    response_format: {
      type: "json_schema",
      json_schema: GROUNDED_RESPONSE_JSON_SCHEMA,
    },
    max_tokens: MAX_OUTPUT_TOKENS,
    // No `temperature` — see the constant's former definition above for why.
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const onCallerAbort = () => controller.abort();
  request.signal?.addEventListener("abort", onCallerAbort, { once: true });

  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  const fail = (failure: OpenRouterFailure): OpenRouterFailureResult => ({
    ok: false,
    failure,
    latencyMs: elapsed(),
    cacheBreakpointApplied,
  });

  try {
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          // Never logged, never echoed, never included in an error path.
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "Cadre AI Support Chatbot",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
    } catch {
      // The thrown error is not inspected beyond this: fetch failures can carry
      // the request in `cause`, and the request holds the key.
      if (request.signal?.aborted) return fail({ kind: "aborted" });
      return fail({ kind: controller.signal.aborted ? "timeout" : "network" });
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      if (!response.ok) {
        return fail({
          kind: kindForStatus(response.status),
          status: response.status,
          retryAfterSeconds: readRetryAfter(response.headers),
        });
      }
      return fail({ kind: "network", status: response.status });
    }

    if (!response.ok) {
      return fail({
        kind: kindForStatus(response.status),
        status: response.status,
        upstreamCode: readUpstreamCode(payload),
        retryAfterSeconds: readRetryAfter(response.headers),
      });
    }

    if (!isRecord(payload)) {
      return fail({ kind: "upstream-error", status: response.status });
    }

    // OpenRouter can return 200 with an error object in the body — a provider
    // failure after the request was accepted.
    if (isRecord(payload.error)) {
      const upstreamStatus = numberOrNull(payload.error.code);
      return fail({
        kind:
          upstreamStatus !== null
            ? kindForStatus(upstreamStatus)
            : "upstream-error",
        status: response.status,
        upstreamCode: readUpstreamCode(payload),
      });
    }

    const content = readContent(payload);
    if (content === null) {
      return fail({ kind: "no-content", status: response.status });
    }

    return {
      ok: true,
      content,
      finishReason: readFinishReason(payload),
      generationId: stringOrNull(payload.id),
      provider: stringOrNull(payload.provider),
      model: stringOrNull(payload.model),
      usage: readUsage(payload),
      latencyMs: elapsed(),
      cacheBreakpointApplied,
    };
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", onCallerAbort);
  }
}
