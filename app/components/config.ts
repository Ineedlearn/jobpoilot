import type { Board } from "../../lib/sources/boards";

export type Provider = "anthropic" | "deepseek" | "openai";
export interface Config {
  provider: Provider;
  apiKey: string;
  model: string;
  baseURL: string;
  searchProvider: "tavily" | "serper";
  searchKey: string;
  boards: Board[];
}
export const EMPTY_CONFIG: Config = { provider: "anthropic", apiKey: "", model: "", baseURL: "", searchProvider: "tavily", searchKey: "", boards: [] };

export const CONFIG_KEY = "job-pilot:config";
export const WORK_KEY = "job-pilot:work";

export function configHeaders(c: Config): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json", "x-llm-provider": c.provider, "x-output-lang": "zh", "x-search-provider": c.searchProvider };
  if (c.apiKey) h["x-llm-api-key"] = c.apiKey;
  if (c.model) h["x-llm-model"] = c.model;
  if (c.provider === "openai" && c.baseURL) h["x-llm-base-url"] = c.baseURL;
  if (c.searchKey) h["x-search-api-key"] = c.searchKey;
  return h;
}

/** localStorage can be full, blocked or hand-edited; none of that should break the page. */
export function load<T extends object>(key: string, fallback: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    return saved && typeof saved === "object" ? { ...fallback, ...saved } : fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep working from memory.
  }
}
