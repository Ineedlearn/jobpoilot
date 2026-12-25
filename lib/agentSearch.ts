import type { ScoredJob } from "./pipeline";
import type { Posting } from "./posting";
import { hasSearchKey, searchWeb, type SearchConfig, type SearchHit } from "./search";
import { searchSources } from "./sources";
import type { Board } from "./sources/boards";

const OFFICIAL_PER_QUERY = 8;

/**
 * The agent's search tool: official career sites (no key needed) plus the open
 * web when a search key is configured. Official hits arrive with the ad's text.
 */
export async function agentSearch(query: string, cfg: SearchConfig, boards?: Board[]): Promise<SearchHit[]> {
  const [official, web] = await Promise.allSettled([
    searchSources(query, boards),
    hasSearchKey(cfg) ? searchWeb(query, cfg, 8) : Promise.resolve([]),
  ]);
  if (official.status === "rejected" && web.status === "rejected") throw web.reason;
  const hits: SearchHit[] =
    official.status === "fulfilled"
      ? official.value.postings.slice(0, OFFICIAL_PER_QUERY).map((p) => ({
          title: `${p.title} - ${p.company}`,
          url: p.url,
          snippet: `${p.location} ${p.postedAt}`.trim(),
          page: p.description.slice(0, 1500),
        }))
      : [];
  if (web.status === "fulfilled") hits.push(...web.value);
  // Without this a rejected search key would look like "no jobs found".
  if (!hits.length && web.status === "rejected") throw web.reason;
  return hits;
}

export function scoredToPosting(job: ScoredJob): Posting {
  const url = job.officialUrl || job.platformUrl;
  const list = (name: string, items: string[]) => (items?.length ? `${name}\n${items.map((i) => `- ${i}`).join("\n")}` : "");
  return {
    id: `agent:${url}|${job.title}`,
    source: "Agent 搜索",
    company: job.company,
    title: job.title,
    location: job.location,
    url,
    description: [list("工作职责", job.responsibilities), list("岗位要求", job.mustHave), list("加分项", job.niceToHave)].filter(Boolean).join("\n\n"),
    postedAt: /^\d{4}-\d{2}-\d{2}$/.test(job.postedOrUpdated) ? job.postedOrUpdated : "",
    kind: job.recruitType === "campus" ? "campus" : job.employmentType === "internship" ? "intern" : job.recruitType === "social" ? "social" : "unknown",
    minYears: null,
  };
}
