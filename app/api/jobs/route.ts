import { jobSearchQueries, scoreAndRecommendJobs, type MasterProfile } from "../../../lib/pipeline";
import { llmConfigFromHeaders } from "../../../lib/llm";
import { searchWeb, searchConfigFromHeaders, type SearchHit } from "../../../lib/search";

export const dynamic = "force-dynamic";

/** POST /api/jobs { profile, queries? } -> { jobs, recommendation, queries, note }. */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);
  const searchCfg = searchConfigFromHeaders(request.headers);

  let body: { profile?: MasterProfile; queries?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.profile) {
    return Response.json({ error: "Missing profile. Build your profile first." }, { status: 400 });
  }

  try {
    const queries = body.queries?.length ? body.queries : await jobSearchQueries(body.profile, llm);

    // Search the web for each query, then dedupe hits by URL.
    const seen = new Set<string>();
    const hits: SearchHit[] = [];
    for (const q of queries) {
      const results = await searchWeb(q, searchCfg, 8);
      for (const r of results) {
        if (r.url && !seen.has(r.url)) {
          seen.add(r.url);
          hits.push(r);
        }
      }
    }

    if (hits.length === 0) {
      return Response.json({ jobs: [], recommendation: { safe: [], reach: [], why: "" }, queries, note: "No web results." });
    }

    const scored = await scoreAndRecommendJobs(body.profile, hits, llm);

    // Enforce real, accessible links: every job must carry a URL that actually
    // appeared in the search results. Strip invented URLs; drop link-less jobs.
    const normalize = (u: string): string => {
      try {
        const url = new URL(u.trim());
        return (url.host + url.pathname).replace(/\/+$/, "").toLowerCase();
      } catch {
        return "";
      }
    };
    const realMap = new Map<string, string>();
    for (const h of hits) {
      const n = normalize(h.url);
      if (n) realMap.set(n, h.url);
    }
    let droppedHard = 0;
    const verified = scored.jobs
      .map((j) => {
        const off = realMap.get(normalize(j.officialUrl)) ?? "";
        const plat = realMap.get(normalize(j.platformUrl)) ?? "";
        return { ...j, officialUrl: off, platformUrl: plat };
      })
      .filter((j) => j.officialUrl || j.platformUrl)
      // Hard filter: drop clear location / degree mismatches.
      .filter((j) => {
        const bad = j.locationMatch === "no" || j.degreeMatch === "no";
        if (bad) droppedHard++;
        return !bad;
      });
    const keptIds = new Set(verified.map((j) => j.id));
    const recommendation = {
      safe: scored.recommendation.safe.filter((id) => keptIds.has(id)),
      reach: scored.recommendation.reach.filter((id) => keptIds.has(id)),
      why: scored.recommendation.why,
    };

    return Response.json({
      jobs: verified,
      recommendation,
      queries,
      note:
        `Open-web search (official career pages / school pages / aggregators). Every listed job links to a real search-result URL${
          droppedHard ? `; filtered ${droppedHard} location/degree mismatch(es)` : ""
        }; platform-internal listings (Boss/猎聘/智联) can't be reliably verified — check each link before applying.`,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Job search failed" }, { status: 500 });
  }
}
