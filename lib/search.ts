/**
 * Web search for real job postings via an external search API.
 * Supported: Tavily (default) and Serper (google.serper.dev).
 * Keys come from a per-request config (BYOK) or server env.
 *
 * Honest limitation: this searches the open web (company career sites, school
 * placement pages, news, some aggregators). It cannot reliably retrieve the
 * internal listings of anti-bot platforms (Boss直聘 / 猎聘 / 智联 / 实习僧).
 */

export type SearchProvider = "tavily" | "serper";

export interface SearchConfig {
  provider?: SearchProvider;
  apiKey?: string;
}

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
  /** Page text, when the agent opened this result. */
  page?: string;
}

function resolve(cfg?: SearchConfig): { provider: SearchProvider; apiKey: string } {
  const provider = (cfg?.provider || (process.env.SEARCH_PROVIDER as SearchProvider) || "tavily") as SearchProvider;
  const apiKey =
    cfg?.apiKey?.trim() ||
    (provider === "serper" ? process.env.SERPER_API_KEY : process.env.TAVILY_API_KEY) ||
    "";
  if (!apiKey) {
    throw new Error(
      `No ${provider} API key. Add a search API key in the app, or set ${
        provider === "serper" ? "SERPER_API_KEY" : "TAVILY_API_KEY"
      }.`,
    );
  }
  return { provider, apiKey };
}

export function hasSearchKey(cfg?: SearchConfig): boolean {
  try {
    return !!resolve(cfg).apiKey;
  } catch {
    return false;
  }
}

export async function searchWeb(query: string, cfg?: SearchConfig, maxResults = 8): Promise<SearchHit[]> {
  const { provider, apiKey } = resolve(cfg);

  if (provider === "serper") {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, num: maxResults }),
    });
    if (!res.ok) throw new Error(`Serper request failed (${res.status}). ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { organic?: { title?: string; link?: string; snippet?: string }[] };
    return (data.organic ?? []).slice(0, maxResults).map((o) => ({
      title: o.title ?? "",
      url: o.link ?? "",
      snippet: o.snippet ?? "",
    }));
  }

  // Tavily
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: "advanced",
    }),
  });
  if (!res.ok) throw new Error(`Tavily request failed (${res.status}). ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (data.results ?? []).slice(0, maxResults).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    snippet: r.content ?? "",
  }));
}

export function searchConfigFromHeaders(h: Headers): SearchConfig {
  const provider = h.get("x-search-provider") as SearchProvider | null;
  return {
    provider: provider ?? undefined,
    apiKey: h.get("x-search-api-key") ?? undefined,
  };
}
