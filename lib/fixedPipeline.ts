import type { JobsResult, MasterProfile } from "./pipeline";
import type { SearchHit } from "./search";
import { dedupeHits, verifyJobs, type VerifiedResult } from "./verify";

export interface FixedDeps {
  makeQueries(profile: MasterProfile): Promise<string[]>;
  search(query: string): Promise<SearchHit[]>;
  score(profile: MasterProfile, hits: SearchHit[]): Promise<JobsResult>;
}

export interface FixedRun extends VerifiedResult {
  queries: string[];
  hitCount: number;
}

/** Baseline: write all queries up front, search each once, score once. */
export async function runFixedPipeline(profile: MasterProfile, deps: FixedDeps, given?: string[]): Promise<FixedRun> {
  const queries = given?.length ? given : await deps.makeQueries(profile);
  const settled = await Promise.allSettled(queries.map((query) => deps.search(query)));
  const ok = settled.filter((s) => s.status === "fulfilled");
  // One failed query is tolerable; all of them failing is a real error.
  if (queries.length && !ok.length) throw (settled[0] as PromiseRejectedResult).reason;

  const hits = dedupeHits(ok.flatMap((s) => s.value));
  const scored: JobsResult = hits.length
    ? await deps.score(profile, hits)
    : { jobs: [], recommendation: { safe: [], reach: [], why: "" } };
  return { ...verifyJobs(scored, hits), queries, hitCount: hits.length };
}
