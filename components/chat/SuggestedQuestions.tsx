/**
 * A few genuine opening questions, drawn from what Phase 1 actually curated
 * (`lib/knowledge/claims.ts`, read but not edited): positioning
 * (`positioning-consultancy`), core services (`core-services`), the AI
 * Maturity Index (`ai-maturity-index`), and booking
 * (`booking-talk-to-strategist`). Not filler topics.
 */
"use client";

const SUGGESTED_QUESTIONS: readonly string[] = [
  "What does Cadre AI do?",
  "What is the AI Maturity Index?",
  "What services does Cadre AI offer?",
  "How do I book a call with an AI strategist?",
];

interface SuggestedQuestionsProps {
  readonly onSelect: (question: string) => void;
  readonly disabled?: boolean;
}

export function SuggestedQuestions({ onSelect, disabled }: SuggestedQuestionsProps) {
  return (
    <div className="mx-auto max-w-md py-6 text-center">
      <p className="mb-3 text-sm text-zinc-500">
        Ask about Cadre AI, or try one of these:
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {SUGGESTED_QUESTIONS.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => onSelect(question)}
            disabled={disabled}
            className="rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {question}
          </button>
        ))}
      </div>
    </div>
  );
}
