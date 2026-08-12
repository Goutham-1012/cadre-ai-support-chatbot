/**
 * Turn URLs inside assistant answer text into linkable segments.
 *
 * The answer is model-generated text. It is rendered as React children (never
 * `dangerouslySetInnerHTML`), so this returns *data* — a list of segments — and
 * the component decides what to render. No HTML is ever constructed here.
 *
 * WHAT MAY BECOME A LINK, and nothing else:
 *
 *   1. A valid http/https URL whose hostname is exactly `cadreai.com` or
 *      `www.cadreai.com`.
 *   2. A URL that exactly matches one of the resolved `sources` supplied by the
 *      server with this same response.
 *
 * Any other URL the model emits stays plain text. That matters: the model can
 * write a plausible-looking URL to a domain nobody vetted, and making it
 * clickable would hand a user a link this application never verified. The
 * grounding contract governs *claims*; this is the same discipline applied to
 * *navigation*.
 */

export type AnswerSegment =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "link"; readonly href: string; readonly label: string };

/** Deliberately conservative: stops at whitespace and quote/bracket characters. */
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;

const ALLOWED_HOSTNAMES = new Set(["cadreai.com", "www.cadreai.com"]);

/**
 * Split trailing sentence punctuation off a matched URL.
 *
 * "…contact form at https://cadreai.com/contact." must link to
 * `https://cadreai.com/contact` — the full stop belongs to the sentence, not
 * the href. Closing brackets are only stripped when unbalanced, so a URL that
 * legitimately contains them is left intact.
 */
function splitTrailingPunctuation(raw: string): {
  url: string;
  trailing: string;
} {
  let end = raw.length;

  while (end > 0) {
    const ch = raw[end - 1];

    if (".,;:!?".includes(ch)) {
      end -= 1;
      continue;
    }

    if (ch === ")" || ch === "]") {
      const open = ch === ")" ? "(" : "[";
      const slice = raw.slice(0, end);
      const opens = slice.split(open).length - 1;
      const closes = slice.split(ch).length - 1;
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }

    break;
  }

  return { url: raw.slice(0, end), trailing: raw.slice(end) };
}

/** The two-rule allowlist. Anything not matching stays plain text. */
function isLinkable(url: string, allowedSourceUrls: ReadonlySet<string>): boolean {
  if (allowedSourceUrls.has(url)) return true;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  return ALLOWED_HOSTNAMES.has(parsed.hostname.toLowerCase());
}

/**
 * Build the set of source URLs this specific response is allowed to link.
 *
 * Only values that actually parse as http/https URLs are included — a
 * `take-home-brief` source is a document citation, not a link, and must never
 * become one.
 */
export function allowedUrlsFrom(
  sources: readonly { readonly source: string }[] | undefined,
): ReadonlySet<string> {
  const allowed = new Set<string>();
  for (const { source } of sources ?? []) {
    try {
      const parsed = new URL(source);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        allowed.add(source);
      }
    } catch {
      // Not a URL — a citation string. Correctly skipped.
    }
  }
  return allowed;
}

/**
 * Split `answer` into text and link segments.
 *
 * Every character of the input appears in exactly one segment, in order, so
 * rendering the segments reproduces the original text verbatim — whitespace and
 * line breaks included, which `whitespace-pre-wrap` then preserves.
 */
export function linkifyAnswer(
  answer: string,
  sources?: readonly { readonly source: string }[],
): readonly AnswerSegment[] {
  const allowedSourceUrls = allowedUrlsFrom(sources);
  const segments: AnswerSegment[] = [];
  let cursor = 0;

  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = URL_PATTERN.exec(answer)) !== null) {
    const matchStart = match.index;
    const raw = match[0];
    const { url, trailing } = splitTrailingPunctuation(raw);

    if (url.length === 0 || !isLinkable(url, allowedSourceUrls)) {
      // Leave it in place as ordinary text — handled by the tail append below.
      continue;
    }

    if (matchStart > cursor) {
      segments.push({ kind: "text", value: answer.slice(cursor, matchStart) });
    }

    segments.push({ kind: "link", href: url, label: url });

    if (trailing.length > 0) {
      segments.push({ kind: "text", value: trailing });
    }

    cursor = matchStart + raw.length;
  }

  if (cursor < answer.length) {
    segments.push({ kind: "text", value: answer.slice(cursor) });
  }

  return segments;
}
