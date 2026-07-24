import Anthropic from "@anthropic-ai/sdk";

/**
 * Central Claude client for job-pilot.
 *
 * The API key is read from the environment (process.env.ANTHROPIC_API_KEY),
 * which vinext loads from git-ignored .env* files in dev and from Worker
 * secrets in production. The key is NEVER hardcoded and NEVER shipped to the
 * browser — every function here must run on the server only.
 */

export const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-4-8";

let envClient: Anthropic | null = null;

/**
 * Get a Claude client. If `apiKey` is passed (a user's own "bring your own key"),
 * a fresh client is built for that request only — the key is never cached or
 * persisted. Otherwise the server's ANTHROPIC_API_KEY env var is used.
 */
export function getAnthropic(apiKey?: string): Anthropic {
  const userKey = apiKey?.trim();
  if (userKey) {
    return new Anthropic({ apiKey: userKey });
  }
  const envKey = process.env.ANTHROPIC_API_KEY;
  if (!envKey) {
    throw new Error(
      "No Anthropic API key available. Add your own key in the app, or set ANTHROPIC_API_KEY in .env.local on the server.",
    );
  }
  if (!envClient) {
    envClient = new Anthropic({ apiKey: envKey });
  }
  return envClient;
}

/**
 * Run a single Claude request that must return JSON matching `schema`.
 * Uses structured outputs so the response is guaranteed-parseable JSON.
 */
export async function askJson<T = unknown>(opts: {
  system?: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  apiKey?: string;
}): Promise<T> {
  const anthropic = getAnthropic(opts.apiKey);
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    output_config: {
      format: { type: "json_schema", schema: opts.schema },
    },
  });
  const text = res.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") {
    throw new Error("Claude returned no text content");
  }
  return JSON.parse(text.text) as T;
}

/** Run a single Claude request that returns free-form Markdown text. */
export async function askText(opts: {
  system?: string;
  prompt: string;
  maxTokens?: number;
  apiKey?: string;
}): Promise<string> {
  const anthropic = getAnthropic(opts.apiKey);
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  });
  return res.content
    .filter((b) => b.type === "text")
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
}
