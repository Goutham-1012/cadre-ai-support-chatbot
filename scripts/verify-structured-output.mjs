/**
 * ADR-006 contract verification — one live request, sanitized output.
 *
 * Verifies that `anthropic/claude-sonnet-5` via OpenRouter honours a strict
 * JSON-schema `response_format` and returns the grounding contract shape.
 *
 * Run:  node --env-file=.env.local scripts/verify-structured-output.mjs
 *
 * SAFETY: reads only process.env.OPENROUTER_API_KEY and OPENROUTER_MODEL.
 * Never prints the key, the Authorization header, process.env, or file
 * contents. Every printed line below is an explicit literal or a derived
 * boolean/string that has been checked.
 */

const API_KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.OPENROUTER_MODEL ?? "anthropic/claude-sonnet-5";
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

if (!API_KEY) {
  console.error(
    "OPENROUTER_API_KEY is not set. Run with: node --env-file=.env.local scripts/verify-structured-output.mjs",
  );
  process.exit(1);
}

/** The ADR-006 contract, as a strict JSON schema. */
const RESPONSE_SCHEMA = {
  name: "chatbot_response",
  strict: true,
  schema: {
    type: "object",
    properties: {
      answer: { type: "string" },
      disposition: {
        type: "string",
        enum: ["answered", "escalate", "redirect"],
      },
      sourceIds: { type: "array", items: { type: "string" } },
    },
    required: ["answer", "disposition", "sourceIds"],
    additionalProperties: false,
  },
};

const body = {
  model: MODEL,
  // require_parameters excludes endpoints that do not support every parameter
  // in this request. Three of the eight endpoints serving this model do not
  // list `structured_outputs`; without this, routing could select one of them.
  provider: { require_parameters: true },
  max_tokens: 200,
  messages: [
    {
      role: "system",
      content:
        "You answer only from the supplied knowledge. Knowledge: [{id: 'test-claim', claim: 'Cadre AI is an AI strategy and implementation consultancy.'}]. " +
        "Use disposition 'answered' with the ids you used; 'escalate' if the knowledge does not cover it; 'redirect' if off-topic.",
    },
    { role: "user", content: "What does Cadre AI do?" },
  ],
  response_format: { type: "json_schema", json_schema: RESPONSE_SCHEMA },
};

const ALLOWED_KEYS = new Set(["answer", "disposition", "sourceIds"]);
const ALLOWED_DISPOSITIONS = new Set(["answered", "escalate", "redirect"]);

/**
 * The only claim id supplied in the fixture below. ADR-006 requires the server
 * to reject invented citations, so the verifier must too — otherwise it proves
 * a response *looks* grounded without proving it references a real source.
 * `["completely-made-up-id"]` must fail here.
 */
const ALLOWED_SOURCE_IDS = new Set(["test-claim"]);

const line = (label, value) => console.log(`${label.padEnd(22)} ${value}`);

let res;
try {
  res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`, // never logged
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
} catch (err) {
  // Print only the error name/message — never the request, which holds the key.
  console.error(`network failure: ${err?.name ?? "Error"}: ${err?.message ?? "unknown"}`);
  process.exit(1);
}

line("model requested:", MODEL);
line("http status:", res.status);

if (!res.ok) {
  let detail = "(no parseable body)";
  try {
    const errJson = await res.json();
    detail = errJson?.error?.message ?? JSON.stringify(errJson?.error ?? errJson);
  } catch {
    /* leave default */
  }
  line("error:", detail);
  line("VERDICT:", "FAIL — request rejected");
  process.exit(1);
}

const payload = await res.json();
const content = payload?.choices?.[0]?.message?.content;

line("served by provider:", payload?.provider ?? "(not reported)");
line("model served:", payload?.model ?? "(not reported)");
line("finish reason:", payload?.choices?.[0]?.finish_reason ?? "(not reported)");

let parsed;
let parseOk = true;
try {
  parsed = JSON.parse(content);
} catch {
  parseOk = false;
}
line("content parses:", parseOk);

if (!parseOk) {
  line("VERDICT:", "FAIL — content was not valid JSON");
  process.exit(1);
}

// `null`, a bare array, or a scalar are all valid JSON but not the contract.
// Guard before Object.keys(), which throws on null — a crash here would look
// like a broken verifier rather than the contract violation it actually is.
const parsedIsObject =
  parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);

line("content is object:", parsedIsObject);

if (!parsedIsObject) {
  line("VERDICT:", "FAIL — content was not a JSON object");
  process.exit(1);
}

const keys = Object.keys(parsed);
const hasAnswer = typeof parsed.answer === "string";
const hasDisposition = typeof parsed.disposition === "string";
const sourceIdsIsArray = Array.isArray(parsed.sourceIds);
const sourceIdsAllStrings =
  sourceIdsIsArray && parsed.sourceIds.every((s) => typeof s === "string");
const dispositionValid = ALLOWED_DISPOSITIONS.has(parsed.disposition);
const extraKeys = keys.filter((k) => !ALLOWED_KEYS.has(k));

// ADR-006 semantic rule, not just JSON shape: an "answered" disposition with
// no sourceIds is an ungrounded answer, which is precisely what this
// architecture exists to prevent. Shape-valid but contract-invalid.
// Guarded on sourceIdsIsArray: if the field is missing entirely, this must
// report a clean contract failure, not throw on `.length` of undefined.
const answeredHasSources =
  parsed.disposition !== "answered" ||
  (sourceIdsIsArray && parsed.sourceIds.length > 0);

// Every cited id must resolve to a source that actually exists. An invented
// id is a fabricated citation — structurally valid, semantically a lie.
// (`every` on an empty array is true, so escalate/redirect are unaffected.)
const sourceIdsKnown =
  sourceIdsIsArray && parsed.sourceIds.every((id) => ALLOWED_SOURCE_IDS.has(id));

line("all 3 fields present:", hasAnswer && hasDisposition && sourceIdsIsArray);
line("answer is string:", hasAnswer);
line("disposition valid:", `${dispositionValid} (${dispositionValid ? parsed.disposition : "UNEXPECTED VALUE"})`);
line("sourceIds array:", sourceIdsIsArray);
line("sourceIds all strings:", sourceIdsAllStrings);
line("sourceIds count:", sourceIdsIsArray ? parsed.sourceIds.length : "n/a");
line("sourceIds known:", sourceIdsKnown);
line("answered has sources:", answeredHasSources);
line("extra properties:", extraKeys.length === 0 ? "none" : extraKeys.join(", "));

// Usage is cost evidence, not content — safe to print.
const u = payload?.usage;
if (u) line("tokens (p/c/total):", `${u.prompt_tokens}/${u.completion_tokens}/${u.total_tokens}`);

const pass =
  hasAnswer &&
  hasDisposition &&
  dispositionValid &&
  sourceIdsIsArray &&
  sourceIdsAllStrings &&
  sourceIdsKnown &&
  answeredHasSources &&
  extraKeys.length === 0;

line("VERDICT:", pass ? "PASS — contract honoured" : "FAIL — contract violated");
process.exit(pass ? 0 : 1);
