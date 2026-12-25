/**
 * Fixed pipeline vs agent loop on hand-labelled job ads.
 *   npm run eval:check              validate the data, no model calls
 *   npm run eval -- --runs 3        run both strategies (needs an LLM key in .env.local)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runJobAgent, type TokenUsage } from "../lib/agentLoop";
import { llmDecider } from "../lib/decide";
import { runFixedPipeline } from "../lib/fixedPipeline";
import { resolve } from "../lib/llm";
import { jobSearchQueries, scoreAndRecommendJobs, type MasterProfile } from "../lib/pipeline";
import { frozenWeb, LABELS, mean, measure, parseCases, type RunMetrics } from "./lib";

const { values: args } = parseArgs({
  options: {
    check: { type: "boolean", default: false },
    runs: { type: "string", default: "3" },
    cases: { type: "string", default: "evals/cases.jsonl" },
    profile: { type: "string", default: "evals/profile.json" },
  },
});

interface Row extends RunMetrics {
  strategy: "fixed" | "agent";
  run: number;
  steps: number | null;
  seconds: number;
  tokens: number;
}

async function main() {
  for (const file of [args.cases, args.profile]) {
    if (!existsSync(file)) throw new Error(`${file} not found. See "Evaluation" in README.md.`);
  }
  const cases = parseCases(readFileSync(args.cases, "utf8"));
  const profile = JSON.parse(readFileSync(args.profile, "utf8")) as MasterProfile;
  const counts = LABELS.map((l) => `${cases.filter((c) => c.label === l).length} ${l}`).join(", ");
  console.log(`${cases.length} cases: ${counts}`);
  if (cases.length < 30) console.log("Fewer than 30 cases: treat any difference as anecdotal.");
  if (args.check) return;

  const runs = Number(args.runs);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer.");
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const { provider, model } = resolve(); // fails early when no key is configured

  const web = frozenWeb(cases);
  const rows: Row[] = [];
  const failures: { strategy: string; run: number; error: string }[] = [];

  for (let run = 1; run <= runs; run++) {
    for (const strategy of ["fixed", "agent"] as const) {
      const used: TokenUsage = { input: 0, output: 0 };
      const llm = {
        onUsage: (u: TokenUsage) => {
          used.input += u.input;
          used.output += u.output;
        },
      };
      const score = (p: MasterProfile, hits: Parameters<typeof scoreAndRecommendJobs>[1]) => scoreAndRecommendJobs(p, hits, llm);
      const startedAt = Date.now();
      try {
        let steps: number | null = null;
        let metrics: RunMetrics;
        if (strategy === "fixed") {
          metrics = measure(cases, await runFixedPipeline(profile, { makeQueries: (p) => jobSearchQueries(p, llm), search: web.search, score }));
        } else {
          const result = await runJobAgent(profile, { decide: llmDecider(llm), search: web.search, fetchPage: web.fetchPage, score });
          steps = result.steps.length;
          metrics = measure(cases, result);
        }
        rows.push({ strategy, run, steps, ...metrics, seconds: (Date.now() - startedAt) / 1000, tokens: used.input + used.output });
        console.log(`run ${run} ${strategy}: done`);
      } catch (error) {
        failures.push({ strategy, run, error: error instanceof Error ? error.message : String(error) });
        console.log(`run ${run} ${strategy}: FAILED ${failures.at(-1)?.error}`);
      }
    }
  }

  const percent = (v: number | null) => (v === null ? "n/a" : `${(v * 100).toFixed(0)}%`);
  const fixed1 = (v: number | null) => (v === null ? "n/a" : v.toFixed(1));
  const line = (strategy: Row["strategy"]) => {
    const own = rows.filter((r) => r.strategy === strategy);
    const avg = (pick: (r: Row) => number | null) => mean(own.map(pick));
    return `| ${strategy} | ${own.length}/${runs} | ${percent(avg((r) => r.precision))} | ${percent(avg((r) => r.recall))} | ${fixed1(avg((r) => r.badShown))} | ${percent(avg((r) => r.inventedLinkRate))} | ${fixed1(avg((r) => r.seconds))} | ${avg((r) => r.tokens)?.toFixed(0) ?? "n/a"} |`;
  };
  const table = [
    `${cases.length} cases (${counts}), ${runs} runs each, ${provider}/${model}, ${new Date().toISOString().slice(0, 10)}`,
    "",
    "| Strategy | Completed | Precision | Recall | Bad jobs shown | Invented links | Seconds | Tokens |",
    "|---|---|---|---|---|---|---|---|",
    line("fixed"),
    line("agent"),
  ].join("\n");

  mkdirSync("evals/results", { recursive: true });
  const base = `evals/results/${new Date().toISOString().replace(/[:.]/g, "-")}`;
  writeFileSync(`${base}.json`, JSON.stringify({ provider, model, runs, rows, failures }, null, 2));
  writeFileSync(`${base}.md`, `${table}\n`);
  console.log(`\n${table}\n\nSaved ${base}.md`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
