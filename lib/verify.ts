/**
 * Deterministic guardrails around model output. Nothing in this file calls an
 * LLM: whatever the model claims about links and scores is re-checked here.
 */
import type { JobsResult, ScoredJob } from "./pipeline";
import type { SearchHit } from "./search";

const TRACKING_PARAM = /^(utm_.+|gclid|fbclid|msclkid|spm|ref|referrer|source|src)$/i;

/**
 * Comparison key for a URL. The query string is kept (minus tracking params)
 * because many career sites identify a job only by it, e.g. /job?jobId=123.
 * Returns "" when the input is not an http(s) URL.
 */
export function canonicalUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  const params = [...url.searchParams]
    .filter(([key]) => !TRACKING_PARAM.test(key))
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
  const query = new URLSearchParams(params).toString();
  // Hash routes (#/job/123) identify a page; plain anchors (#apply) do not.
  const hash = url.hash.startsWith("#/") || url.hash.startsWith("#!") ? url.hash : "";
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.host.toLowerCase()}${path}${query ? `?${query}` : ""}${hash}`;
}

/** Drop hits without a usable URL and collapse duplicates, keeping the first. */
export function dedupeHits(hits: SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  return hits.filter((hit) => {
    const key = canonicalUrl(hit.url);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const SUB_MAX = { hard: 25, skill: 25, project: 25, pref: 15, realism: 10 } as const;

export function levelFor(score: number): string {
  if (score >= 80) return "priority";
  if (score >= 65) return "worth";
  if (score >= 50) return "reach";
  return "skip";
}

/** Total and level are computed from the clamped sub-scores, not taken from the model. */
export function rescore(job: ScoredJob): ScoredJob {
  const sub = { ...job.sub };
  let score = 0;
  for (const key of Object.keys(SUB_MAX) as (keyof typeof SUB_MAX)[]) {
    const raw = Number(sub[key]);
    sub[key] = Number.isFinite(raw) ? Math.min(SUB_MAX[key], Math.max(0, Math.round(raw))) : 0;
    score += sub[key];
  }
  return { ...job, sub, score, level: levelFor(score) };
}

export interface VerifiedResult extends JobsResult {
  dropped: { noRealLink: number; mismatch: number; duplicate: number };
}

/**
 * Keep only jobs that link to a URL the search really returned, pass the
 * location/degree filter, and are not repeats. IDs are reassigned because
 * models sometimes reuse them, which would break selection in the UI.
 */
export function verifyJobs(result: JobsResult, hits: SearchHit[]): VerifiedResult {
  const real = new Map<string, string>();
  for (const hit of hits) {
    const key = canonicalUrl(hit.url);
    if (key && !real.has(key)) real.set(key, hit.url);
  }
  const lookup = (url: string | undefined) => real.get(canonicalUrl(url ?? "")) ?? "";

  const dropped = { noRealLink: 0, mismatch: 0, duplicate: 0 };
  const seen = new Set<string>();
  const idMap = new Map<string, string>();
  const jobs: ScoredJob[] = [];

  for (const job of result.jobs ?? []) {
    const officialUrl = lookup(job.officialUrl);
    const platformUrl = lookup(job.platformUrl);
    if (!officialUrl && !platformUrl) {
      dropped.noRealLink++;
      continue;
    }
    if (job.locationMatch === "no" || job.degreeMatch === "no") {
      dropped.mismatch++;
      continue;
    }
    // Title is part of the key: one page can list several openings.
    const key = `${canonicalUrl(officialUrl || platformUrl)}|${(job.title ?? "").trim().toLowerCase()}`;
    if (seen.has(key)) {
      dropped.duplicate++;
      continue;
    }
    seen.add(key);
    const id = `job-${jobs.length + 1}`;
    if (!idMap.has(job.id)) idMap.set(job.id, id);
    jobs.push(rescore({ ...job, id, officialUrl, platformUrl }));
  }

  const remap = (ids: string[] | undefined) =>
    [...new Set((ids ?? []).map((id) => idMap.get(id)).filter((id): id is string => !!id))];

  return {
    jobs: jobs.sort((a, b) => b.score - a.score),
    recommendation: {
      safe: remap(result.recommendation?.safe),
      reach: remap(result.recommendation?.reach),
      why: result.recommendation?.why ?? "",
    },
    dropped,
  };
}
