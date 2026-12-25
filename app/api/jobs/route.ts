import { jobSearchQueries, scoreAndRecommendJobs, type MasterProfile } from "../../../lib/pipeline";
import { llmConfigFromHeaders } from "../../../lib/llm";
import { searchWeb, searchConfigFromHeaders } from "../../../lib/search";
import { runFixedPipeline } from "../../../lib/fixedPipeline";
import { resultNote } from "../../../lib/note";

export const dynamic = "force-dynamic";

/** POST /api/jobs { profile, queries? } -> { jobs, recommendation, queries, note }. Fixed pipeline. */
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
    const run = await runFixedPipeline(
      body.profile,
      {
        makeQueries: (profile) => jobSearchQueries(profile, llm),
        search: (query) => searchWeb(query, searchCfg, 8),
        score: (profile, hits) => scoreAndRecommendJobs(profile, hits, llm),
      },
      body.queries,
    );
    return Response.json({ ...run, note: resultNote(run, llm.lang) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Job search failed" }, { status: 500 });
  }
}
