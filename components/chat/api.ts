/**
 * The one function that talks to `/api/chat`, plus the type guards that
 * decide whether what came back is the documented success shape, the
 * documented error shape, or neither.
 *
 * Two fallback messages live here, and only here — per the frontend brief,
 * local generic copy is allowed in exactly two cases:
 *   (a) `fetch` itself fails (network down, or our own client-side timeout
 *       aborts it) before any HTTP response exists to read a message from;
 *   (b) the response body doesn't parse as JSON, or doesn't match either
 *       documented shape — an undocumented/malformed body.
 * Every other failure surfaces `error.message` from the route byte for byte:
 * no rewriting, no prefixing, no second code-to-copy table.
 */
import type { ApiSource, ChatApiSuccess, Disposition, HistoryTurn } from "./types";

const DISPOSITIONS: readonly Disposition[] = ["answered", "escalate", "redirect"];

function isDisposition(value: unknown): value is Disposition {
  return typeof value === "string" && (DISPOSITIONS as readonly string[]).includes(value);
}

function isSourceKind(value: unknown): value is ApiSource["sourceKind"] {
  return value === "cadreai.com" || value === "take-home-brief";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isApiSource(value: unknown): value is ApiSource {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.source === "string" &&
    isSourceKind(value.sourceKind) &&
    typeof value.verifiedAt === "string"
  );
}

function isChatApiSuccess(value: unknown): value is ChatApiSuccess {
  if (!isRecord(value)) return false;
  return (
    typeof value.answer === "string" &&
    isDisposition(value.disposition) &&
    Array.isArray(value.sourceIds) &&
    value.sourceIds.every((id) => typeof id === "string") &&
    Array.isArray(value.sources) &&
    value.sources.every(isApiSource) &&
    typeof value.requestId === "string" &&
    // Without it the next turn cannot replay this answer as history, so a body
    // missing it is not the documented success shape.
    typeof value.signature === "string"
  );
}

interface ErrorShape {
  readonly code: string;
  readonly message: string;
}

function isChatApiErrorBody(value: unknown): value is { error: ErrorShape } {
  if (!isRecord(value) || !isRecord(value.error)) return false;
  const err = value.error;
  return typeof err.code === "string" && typeof err.message === "string";
}

/**
 * Case (a): `fetch` never produced a response — offline, DNS failure, or our
 * own client-side timeout (see `REQUEST_TIMEOUT_MS`) aborting a hung request.
 * The route's own ceiling is 25-30s; this is set comfortably above it so the
 * server's own timeout response (a real HTTP 504 with `error.message`) wins
 * the race whenever the server is the one that's slow.
 */
export const NETWORK_ERROR_MESSAGE =
  "Couldn't reach Cadre AI's support service, or the request took too long. Check your connection and try again.";

/** Case (b): a response existed but wasn't the documented success or error shape. */
export const MALFORMED_RESPONSE_MESSAGE =
  "Cadre AI's support service sent back a response this app couldn't read. Please try again.";

const REQUEST_TIMEOUT_MS = 35_000;

/**
 * Matches `MAX_HISTORY_MESSAGES` in `app/api/chat/route.ts`. Trimming here
 * means a long-running conversation degrades the same way the route already
 * documents ("send the most recent 20") instead of ever hitting the 413 the
 * route would otherwise return for a longer array.
 */
const MAX_HISTORY_MESSAGES = 20;

export type SendMessageResult =
  | { readonly ok: true; readonly data: ChatApiSuccess }
  | { readonly ok: false; readonly code: string; readonly message: string };

export async function sendChatMessage(
  message: string,
  history: readonly HistoryTurn[],
): Promise<SendMessageResult> {
  const trimmedHistory =
    history.length > MAX_HISTORY_MESSAGES
      ? history.slice(-MAX_HISTORY_MESSAGES)
      : history;

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, history: trimmedHistory }),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timeoutHandle);
    return { ok: false, code: "network_error", message: NETWORK_ERROR_MESSAGE };
  }
  clearTimeout(timeoutHandle);

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, code: "malformed_response", message: MALFORMED_RESPONSE_MESSAGE };
  }

  if (response.ok) {
    if (isChatApiSuccess(body)) return { ok: true, data: body };
    return { ok: false, code: "malformed_response", message: MALFORMED_RESPONSE_MESSAGE };
  }

  if (isChatApiErrorBody(body)) {
    // Verbatim: the route composed this message to be shown to a user as-is.
    return { ok: false, code: body.error.code, message: body.error.message };
  }
  return { ok: false, code: "malformed_response", message: MALFORMED_RESPONSE_MESSAGE };
}
