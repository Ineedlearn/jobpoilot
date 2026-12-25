/**
 * Job-search agent: the model picks the next tool, sees the result, and decides
 * again. Everything it can touch is injected, so tests, the offline demo and
 * the evals all run this same loop.
 *
 * The model chooses; code enforces. Step budget, repeated queries, which URLs
 * may be opened, and link verification are not left to the prompt.
 */
import type { JobsResult, MasterProfile } from "./pipeline";
import type { SearchHit } from "./search";
import { canonicalUrl, dedupeHits, verifyJobs, type VerifiedResult } from "./verify";

export const ACTIONS = ["search_jobs", "fetch_page", "score_jobs", "finish"] as const;
export type AgentAction = (typeof ACTIONS)[number];

export interface Decision {
  action: AgentAction;
  /** Query for search_jobs, URL for fetch_page, otherwise "". */
  input: string;
  reason: string;
}

export interface TokenUsage {
  input: number;
  output: number;
}

export interface AgentStep {
  n: number;
  action: AgentAction;
  input: string;
  reason: string;
  observation: string;
  ok: boolean;
  /** True when code, not the model, chose this step. */
  forced: boolean;
  ms: number;
  tokens: TokenUsage;
}

export interface AgentState {
  profile: MasterProfile;
  steps: AgentStep[];
  hits: SearchHit[];
  stepsLeft: number;
}

export interface AgentDeps {
  decide(state: AgentState): Promise<Decision>;
  search(query: string): Promise<SearchHit[]>;
  fetchPage(url: string): Promise<string>;
  score(profile: MasterProfile, hits: SearchHit[]): Promise<JobsResult>;
  /** Running token total, used to attribute usage to steps. */
  usage?(): TokenUsage;
}

export interface AgentOptions {
  maxSteps?: number;
  signal?: AbortSignal;
  onStep?(step: AgentStep): void;
}

export type StopReason = "finished" | "step_limit" | "errors";

export interface AgentRun extends VerifiedResult {
  steps: AgentStep[];
  queries: string[];
  hitCount: number;
  stopReason: StopReason;
}

const MAX_HITS = 40;
const MAX_CONSECUTIVE_ERRORS = 3;
const APPLY_SCORE = 65;

const EMPTY: VerifiedResult = {
  jobs: [],
  recommendation: { safe: [], reach: [], why: "" },
  dropped: { noRealLink: 0, mismatch: 0, duplicate: 0 },
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const strong = (r: VerifiedResult) => r.jobs.filter((job) => job.score >= APPLY_SCORE).length;
const queryKey = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");

export async function runJobAgent(
  profile: MasterProfile,
  deps: AgentDeps,
  { maxSteps = 8, signal, onStep }: AgentOptions = {},
): Promise<AgentRun> {
  const steps: AgentStep[] = [];
  const queries: string[] = [];
  const tried = new Set<string>();
  const fetched = new Set<string>();
  let hits: SearchHit[] = [];
  let best = null as VerifiedResult | null;
  let unscored = false; // evidence gathered since the last scoring
  let errors = 0;
  let lastError: unknown;
  let stopReason: StopReason = "step_limit";

  const usage = () => deps.usage?.() ?? { input: 0, output: 0 };

  /** Runs one tool and returns what the model will be told about it. */
  async function execute(action: AgentAction, input: string): Promise<string> {
    switch (action) {
      case "search_jobs": {
        const query = input.trim();
        if (!query) throw new Error("search_jobs needs a query.");
        if (tried.has(queryKey(query))) throw new Error("This query was already tried. Change the role, location or level.");
        tried.add(queryKey(query));
        queries.push(query);
        const found = await deps.search(query);
        const before = hits.length;
        hits = dedupeHits([...hits, ...found]).slice(0, MAX_HITS);
        const added = hits.length - before;
        if (added) unscored = true;
        return `${found.length} results, ${added} new (${hits.length} collected).`;
      }
      case "fetch_page": {
        const key = canonicalUrl(input);
        const index = hits.findIndex((hit) => key && canonicalUrl(hit.url) === key);
        if (index < 0) throw new Error("Only URLs returned by search_jobs can be opened.");
        if (fetched.has(key)) throw new Error("This page was already tried.");
        fetched.add(key);
        const page = await deps.fetchPage(hits[index].url);
        hits = hits.map((hit, i) => (i === index ? { ...hit, page } : hit));
        unscored = true;
        return `Read ${page.length} characters from "${hits[index].title}".`;
      }
      case "score_jobs": {
        if (!hits.length) throw new Error("Nothing to score yet. Search first.");
        if (!unscored) throw new Error("Nothing new since the last scoring. Search again or finish.");
        const result = verifyJobs(await deps.score(profile, hits), hits);
        unscored = false;
        // A later scoring pass can be worse; never trade down.
        if (!best || strong(result) > strong(best) || (strong(result) === strong(best) && result.jobs.length > best.jobs.length)) {
          best = result;
        }
        const { noRealLink, mismatch, duplicate } = result.dropped;
        const top = result.jobs.slice(0, 3).map((job) => `${job.title} @ ${job.company} (${job.score})`);
        return (
          `${result.jobs.length} verified jobs, ${strong(result)} scoring ${APPLY_SCORE}+. ` +
          `Dropped: ${noRealLink} without a real link, ${mismatch} location/degree mismatch, ${duplicate} duplicate.` +
          (top.length ? ` Top: ${top.join("; ")}` : "")
        );
      }
      case "finish":
        if (!hits.length && queries.length < 2) throw new Error("No results yet. Try a different query before finishing.");
        return "Done.";
      default:
        throw new Error(`Unknown action "${String(action)}". Use one of: ${ACTIONS.join(", ")}.`);
    }
  }

  while (steps.length < maxSteps) {
    signal?.throwIfAborted();
    const startedAt = Date.now();
    const before = usage();
    const stepsLeft = maxSteps - steps.length;

    let decision: Decision;
    let forced = false;
    if (stepsLeft === 1 && unscored) {
      // Spend the last step on scoring rather than losing the evidence.
      decision = { action: "score_jobs", input: "", reason: "Last step: score what has been collected." };
      forced = true;
    } else {
      try {
        decision = await deps.decide({ profile, steps, hits, stepsLeft });
      } catch (error) {
        signal?.throwIfAborted();
        // Bad key, no quota, unreachable model: retrying each step only burns time.
        if (!best && !hits.length) throw error;
        stopReason = "errors";
        break;
      }
      if (decision.action === "finish" && unscored) {
        decision = { action: "score_jobs", input: "", reason: "Unscored results must be scored before finishing." };
        forced = true;
      }
    }

    let observation: string;
    let ok = true;
    try {
      observation = await execute(decision.action, decision.input ?? "");
      errors = 0;
    } catch (error) {
      signal?.throwIfAborted();
      ok = false;
      errors++;
      lastError = error;
      observation = message(error);
    }

    const after = usage();
    const step: AgentStep = {
      n: steps.length + 1,
      action: decision.action,
      input: decision.input ?? "",
      reason: decision.reason ?? "",
      observation,
      ok,
      forced,
      ms: Date.now() - startedAt,
      tokens: { input: after.input - before.input, output: after.output - before.output },
    };
    steps.push(step);
    onStep?.(step);

    if (ok && decision.action === "finish") {
      stopReason = "finished";
      break;
    }
    if (errors >= MAX_CONSECUTIVE_ERRORS) {
      if (!best && !hits.length) throw lastError;
      stopReason = "errors";
      break;
    }
  }

  // Stopped on errors with evidence in hand: one last attempt to use it.
  if (!best && unscored) best = verifyJobs(await deps.score(profile, hits), hits);

  return { ...(best ?? EMPTY), steps, queries, hitCount: hits.length, stopReason };
}
