/**
 * Client-side types for the chat UI.
 *
 * `Disposition` is imported as a type only from `lib/escalation` — the module
 * that owns its meaning — so this file never restates the three values by
 * hand and can't drift from the server's contract. Everything else here is a
 * plain mirror of what `app/api/chat/route.ts` actually returns (read, never
 * edited) plus the local bookkeeping this UI needs to render a conversation.
 */
import type { Disposition } from "@/lib/escalation";

export type { Disposition };

/**
 * Mirrors `lib/knowledge`'s `SourceKind`, restated locally rather than
 * imported — `lib/knowledge/**` is out of this component's scope entirely,
 * even for a type-only import. The two literals are part of the wire
 * contract in `app/api/chat/route.ts`'s `resolveSources`.
 */
export type SourceKind = "cadreai.com" | "take-home-brief";

export interface ApiSource {
  readonly id: string;
  readonly source: string;
  readonly sourceKind: SourceKind;
  readonly verifiedAt: string;
}

/** The exact shape of a successful (HTTP 200) `/api/chat` response body. */
export interface ChatApiSuccess {
  readonly answer: string;
  readonly disposition: Disposition;
  readonly sourceIds: readonly string[];
  readonly sources: readonly ApiSource[];
  readonly requestId: string;
  /**
   * The route's HMAC over `answer`. Opaque here — this client never reads or
   * checks it, it only hands it back so the server can recognise its own words.
   */
  readonly signature: string;
}

/** The exact shape of a failed `/api/chat` response body. */
export interface ChatApiErrorBody {
  readonly error: { readonly code: string; readonly message: string };
  readonly requestId?: string;
}

/**
 * One entry of conversation history, in exactly the shape `/api/chat`
 * accepts. Never widen this beyond what the route reads — no `sourceIds`, no
 * disposition, no requestId, no UI copy.
 */
export interface HistoryTurn {
  readonly role: "user" | "assistant";
  readonly content: string;
  /**
   * Required on `assistant` turns, absent on `user` ones: the signature the
   * route returned with this answer. Replaying an assistant turn without it is
   * rejected with 400 `unverified_history`, because the server cannot tell a
   * fabricated prior answer from a real one any other way. Optional in the type
   * because one interface covers both roles; `role` decides whether it is
   * needed.
   */
  readonly signature?: string;
}

/** One bubble in the on-screen conversation. */
export type DisplayMessage =
  | {
      readonly kind: "user";
      readonly id: string;
      readonly content: string;
    }
  | {
      readonly kind: "assistant";
      readonly id: string;
      readonly answer: string;
      readonly disposition: Disposition;
      readonly sources: readonly ApiSource[];
      readonly requestId: string;
    }
  | {
      readonly kind: "error";
      readonly id: string;
      readonly code: string;
      readonly message: string;
      /** The user text that produced this failure, so "Try again" can resend it. */
      readonly retryText: string;
    };
