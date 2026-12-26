import Anthropic from "@anthropic-ai/sdk";

/**
 * Multi-provider LLM layer for job-pilot.
 *
 *  - "anthropic": Claude via the official SDK (structured outputs via output_config).
 *  - "deepseek" / "openai": any OpenAI-compatible /chat/completions endpoint
 *    (DeepSeek, OpenAI, Moonshot, Groq, local servers, …) via fetch.
 *
 * A per-request LLMConfig ("bring your own key/model/endpoint") overrides the
 * server env defaults. Keys are used for that request only — never persisted.
 */

export type LLMProvider = "anthropic" | "deepseek" | "openai";

export interface LLMConfig {
  provider?: LLMProvider;
  apiKey?: string;
  model?: string;
  baseURL?: string; // OpenAI-compatible endpoints only
  lang?: "en" | "zh"; // preferred language for user-facing generated content
  onUsage?: (usage: { input: number; output: number }) => void; // called after each text request
}

interface Resolved {
  provider: LLMProvider;
  apiKey: string;
  model: string;
  baseURL: string; // used by the OpenAI-compatible path
  onUsage?: LLMConfig["onUsage"];
}

/** Exported for tests. */
export function resolve(cfg?: LLMConfig): Resolved {
  return { ...resolveProvider(cfg), onUsage: cfg?.onUsage };
}

function resolveProvider(cfg?: LLMConfig): Resolved {
  // A caller-supplied endpoint must come with the caller's own key. Otherwise
  // anyone could have the server send its own key to a host they control.
  if (cfg?.baseURL?.trim() && !cfg.apiKey?.trim() && cfg.provider !== "anthropic") {
    throw new Error("A custom Base URL needs your own API key.");
  }
  const provider = (cfg?.provider || (process.env.LLM_PROVIDER as LLMProvider) || "anthropic") as LLMProvider;
  const strip = (u: string) => u.replace(/\/+$/, "");

  if (provider === "anthropic") {
    const apiKey = cfg?.apiKey?.trim() || process.env.ANTHROPIC_API_KEY || "";
    if (!apiKey) throw new Error("No Anthropic API key. Add your key in the app, or set ANTHROPIC_API_KEY.");
    return { provider, apiKey, model: cfg?.model?.trim() || process.env.ANTHROPIC_MODEL || "claude-opus-4-8", baseURL: "" };
  }

  if (provider === "deepseek") {
    const apiKey = cfg?.apiKey?.trim() || process.env.DEEPSEEK_API_KEY || "";
    if (!apiKey) throw new Error("No DeepSeek API key. Add your key in the app, or set DEEPSEEK_API_KEY.");
    return {
      provider,
      apiKey,
      model: cfg?.model?.trim() || process.env.DEEPSEEK_MODEL || "deepseek-chat",
      baseURL: strip(cfg?.baseURL?.trim() || "https://api.deepseek.com"),
    };
  }

  // Generic OpenAI-compatible.
  const apiKey = cfg?.apiKey?.trim() || process.env.OPENAI_API_KEY || "";
  if (!apiKey) throw new Error("No API key for the OpenAI-compatible provider. Add your key in the app, or set OPENAI_API_KEY.");
  return {
    provider: "openai",
    apiKey,
    model: cfg?.model?.trim() || process.env.OPENAI_MODEL || "gpt-4o-mini",
    baseURL: strip(cfg?.baseURL?.trim() || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"),
  };
}

/** One chat turn; returns the assistant text. `schema` requests JSON output. */
async function chat(
  r: Resolved,
  opts: { system?: string; prompt: string; maxTokens: number; schema?: Record<string, unknown> },
): Promise<string> {
  if (r.provider === "anthropic") {
    const client = new Anthropic({ apiKey: r.apiKey });
    const res = await client.messages.create({
      model: r.model,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      ...(opts.schema ? { output_config: { format: { type: "json_schema", schema: opts.schema } } } : {}),
    });
    r.onUsage?.({ input: res.usage.input_tokens, output: res.usage.output_tokens });
    const block = res.content.find((b) => b.type === "text");
    return block && block.type === "text" ? block.text : "";
  }

  // OpenAI-compatible providers (DeepSeek, OpenAI, …).
  const system = opts.schema
    ? `${opts.system ?? ""}\n\nRespond with ONLY a single JSON object that conforms to this JSON schema. No prose, no markdown code fences.\nJSON schema:\n${JSON.stringify(opts.schema)}`.trim()
    : opts.system;

  const body: Record<string, unknown> = {
    model: r.model,
    max_tokens: opts.maxTokens,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: opts.prompt },
    ],
  };
  if (opts.schema) body.response_format = { type: "json_object" };

  const res = await fetch(`${r.baseURL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${r.apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${r.provider} request failed (${res.status}). ${text.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  r.onUsage?.({ input: data.usage?.prompt_tokens ?? 0, output: data.usage?.completion_tokens ?? 0 });
  return data.choices?.[0]?.message?.content ?? "";
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    // Tolerate code fences / stray prose by extracting the outermost object.
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(text.slice(start, end + 1)) as T;
    }
    throw new Error("Model did not return valid JSON.");
  }
}

export async function askJson<T = unknown>(opts: {
  system?: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  llm?: LLMConfig;
}): Promise<T> {
  const r = resolve(opts.llm);
  const text = await chat(r, {
    system: opts.system,
    prompt: opts.prompt,
    maxTokens: opts.maxTokens ?? 8000,
    schema: opts.schema,
  });
  return parseJson<T>(text);
}

export async function askText(opts: {
  system?: string;
  prompt: string;
  maxTokens?: number;
  llm?: LLMConfig;
}): Promise<string> {
  const r = resolve(opts.llm);
  const text = await chat(r, { system: opts.system, prompt: opts.prompt, maxTokens: opts.maxTokens ?? 8000 });
  return text.trim();
}

export type ImageMediaType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

/** Read an image (e.g. a résumé screenshot) with a vision-capable model. */
export async function askVision(opts: {
  system?: string;
  prompt: string;
  imageBase64: string;
  mediaType: ImageMediaType;
  maxTokens?: number;
  llm?: LLMConfig;
}): Promise<string> {
  const r = resolve(opts.llm);
  const maxTokens = opts.maxTokens ?? 4000;

  if (r.provider === "anthropic") {
    const client = new Anthropic({ apiKey: r.apiKey });
    const res = await client.messages.create({
      model: r.model,
      max_tokens: maxTokens,
      system: opts.system,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: opts.mediaType, data: opts.imageBase64 } },
            { type: "text", text: opts.prompt },
          ],
        },
      ],
    });
    const block = res.content.find((b) => b.type === "text");
    return block && block.type === "text" ? block.text.trim() : "";
  }

  // OpenAI-compatible vision (OpenAI, some others; DeepSeek chat is not vision-capable).
  const body = {
    model: r.model,
    max_tokens: maxTokens,
    messages: [
      ...(opts.system ? [{ role: "system", content: opts.system }] : []),
      {
        role: "user",
        content: [
          { type: "text", text: opts.prompt },
          { type: "image_url", image_url: { url: `data:${opts.mediaType};base64,${opts.imageBase64}` } },
        ],
      },
    ],
  };
  const res = await fetch(`${r.baseURL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${r.apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`${r.provider} vision request failed (${res.status}). ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return (data.choices?.[0]?.message?.content ?? "").trim();
}

/** Build an LLMConfig from request headers (BYOK). Falls back to server env. */
export function llmConfigFromHeaders(h: Headers): LLMConfig {
  const provider = h.get("x-llm-provider") as LLMProvider | null;
  const lang = h.get("x-output-lang");
  return {
    provider: provider ?? undefined,
    // x-anthropic-api-key kept for backward compatibility.
    apiKey: h.get("x-llm-api-key") ?? h.get("x-anthropic-api-key") ?? undefined,
    model: h.get("x-llm-model") ?? undefined,
    baseURL: h.get("x-llm-base-url") ?? undefined,
    lang: lang === "zh" ? "zh" : lang === "en" ? "en" : undefined,
  };
}
