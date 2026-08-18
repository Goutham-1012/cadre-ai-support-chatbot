/**
 * The chat surface: message list, input, and the rendering of whatever
 * `/api/chat` returned. One round trip per turn — there is no streaming
 * state to build for, only "idle", "thinking", and "rendered" (ADR-006).
 *
 * Two things this file is careful never to do:
 *
 * 1. Infer `disposition` from `sources`. `escalate` responses commonly carry
 *    the booking claim in `sources`; only `MessageItem` branching on the
 *    literal `disposition` string keeps that from rendering as an answered
 *    state. This file never inspects `sources.length` to decide anything.
 *
 * 2. Send the server anything beyond the documented history shape. `turns`
 *    below is exactly `{ role: "user" | "assistant", content: string }[]`,
 *    built only from the user's own text and a prior turn's `answer` text —
 *    never `sourceIds`, `disposition`, `requestId`, or any UI copy. It is
 *    only appended to after a turn *completes* (any disposition); a turn
 *    that errored never enters it, so a failed message is never replayed as
 *    if the assistant had answered it.
 */
"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { sendChatMessage } from "./chat/api";
import { MessageItem } from "./chat/MessageItem";
import { SuggestedQuestions } from "./chat/SuggestedQuestions";
import { ThinkingBubble } from "./chat/ThinkingBubble";
import type { DisplayMessage, HistoryTurn } from "./chat/types";

/** Matches `MAX_MESSAGE_CHARS` in `app/api/chat/route.ts` — a courtesy cap, not enforcement. */
const MAX_MESSAGE_CHARS = 4_000;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function Chat() {
  const [messages, setMessages] = useState<readonly DisplayMessage[]>([]);
  const [turns, setTurns] = useState<readonly HistoryTurn[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);

  const inputId = useId();
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isSending]);

  /** One round trip: append the user bubble, call the API, append exactly one result bubble. */
  const runTurn = useCallback(
    async (userText: string, historyForRequest: readonly HistoryTurn[]) => {
      setIsSending(true);
      const result = await sendChatMessage(userText, historyForRequest);

      if (result.ok) {
        const { data } = result;
        setMessages((prev) => [
          ...prev,
          {
            kind: "assistant",
            id: newId(),
            answer: data.answer,
            disposition: data.disposition,
            sources: data.sources,
            requestId: data.requestId,
          },
        ]);
        // Only a completed turn joins history sent to the API — any
        // disposition counts as completed (answered, escalate, redirect).
        setTurns((prev) => [
          ...prev,
          { role: "user", content: userText },
          // The signature travels with the turn: the route only accepts an
          // assistant message back if it signed that exact text.
          { role: "assistant", content: data.answer, signature: data.signature },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            kind: "error",
            id: newId(),
            code: result.code,
            message: result.message,
            retryText: userText,
          },
        ]);
        // Deliberately not added to `turns`: a failed request produced no
        // assistant answer, so there is no completed turn to replay.
      }
      setIsSending(false);
    },
    [],
  );

  const submitMessage = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text || isSending) return;

      setMessages((prev) => [...prev, { kind: "user", id: newId(), content: text }]);
      setInput("");
      void runTurn(text, turns);
    },
    [isSending, runTurn, turns],
  );

  const retryMessage = useCallback(
    (errorId: string, retryText: string) => {
      if (isSending) return;
      setIsSending(true);
      void (async () => {
        const result = await sendChatMessage(retryText, turns);
        if (result.ok) {
          const { data } = result;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === errorId
                ? {
                    kind: "assistant" as const,
                    id: newId(),
                    answer: data.answer,
                    disposition: data.disposition,
                    sources: data.sources,
                    requestId: data.requestId,
                  }
                : m,
            ),
          );
          setTurns((prev) => [
            ...prev,
            { role: "user", content: retryText },
            { role: "assistant", content: data.answer, signature: data.signature },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === errorId
                ? { kind: "error" as const, id: errorId, code: result.code, message: result.message, retryText }
                : m,
            ),
          );
        }
        setIsSending(false);
      })();
    },
    [isSending, turns],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitMessage(input);
  };

  return (
    // The outer container carries the surface colour edge to edge, so a wide
    // viewport shows the app's own background rather than the body's (which is
    // near-black under prefers-color-scheme: dark — the original cause of the
    // black side margins).
    //
    // The application itself is full-width: `max-w-none` means header,
    // conversation, and composer all span the viewport, with padding that grows
    // on larger screens instead of a hard width cap. Readability is handled
    // where it belongs — on the individual message bubbles (`lg:max-w-2xl` in
    // MessageItem), not by shrinking the whole application.
    <div className="flex h-dvh w-full justify-center bg-zinc-50">
      <div className="flex h-full w-full max-w-none flex-col">
        <header className="border-b border-zinc-200 bg-white px-4 py-3 sm:px-6 lg:px-8">
          <h1 className="text-base font-semibold text-zinc-900">Cadre AI Support</h1>
          <p className="text-xs text-zinc-500">
            Ask about Cadre&apos;s services, industries, or how to get started.
          </p>
        </header>

        <div
          role="log"
          aria-live="polite"
          aria-label="Conversation with Cadre AI support"
          className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8"
        >
          {messages.length === 0 && (
            <SuggestedQuestions onSelect={submitMessage} disabled={isSending} />
          )}
          {messages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              onRetry={retryMessage}
              retryDisabled={isSending}
            />
          ))}
          {isSending && <ThinkingBubble />}
          <div ref={listEndRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-end gap-2 border-t border-zinc-200 bg-white px-4 py-3 sm:px-6 lg:px-8"
        >
          <label htmlFor={inputId} className="sr-only">
            Message Cadre AI support
          </label>
          <input
            id={inputId}
            name="message"
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={isSending}
            maxLength={MAX_MESSAGE_CHARS}
            placeholder="Ask a question about Cadre AI…"
            autoComplete="off"
            aria-label="Message Cadre AI support"
            className="min-w-0 flex-1 rounded-full border border-zinc-300 bg-white px-4 py-2.5 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-500 disabled:cursor-not-allowed disabled:bg-zinc-100"
          />
          <button
            type="submit"
            disabled={isSending || input.trim().length === 0}
            className="shrink-0 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
          >
            {isSending ? "Sending…" : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}
