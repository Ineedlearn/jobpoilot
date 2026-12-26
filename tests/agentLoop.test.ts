import assert from "node:assert/strict";
import test from "node:test";
import { runJobAgent, type AgentAction, type AgentDeps, type Decision } from "../lib/agentLoop";
import { demoDeps, demoProfile } from "../lib/demo";
import { runFixedPipeline } from "../lib/fixedPipeline";
import { hit, job, result } from "./helpers";

const act = (action: AgentAction, input = ""): Decision => ({ action, input, reason: "" });

function deps(script: Decision[], extra: Partial<AgentDeps> = {}): AgentDeps {
  let i = 0;
  return {
    decide: async () => script[Math.min(i++, script.length - 1)],
    search: async () => [hit("https://a.example.com/1")],
    fetchPage: async () => "page text",
    score: async () => result(job()),
    ...extra,
  };
}

test("search, read, score, finish; the scorer sees the page text", async () => {
  let page = "";
  const script = [act("search_jobs", "ai"), act("fetch_page", "https://a.example.com/1"), act("score_jobs"), act("finish")];
  const run = await runJobAgent(demoProfile, deps(script, {
    score: async (_p, hits) => {
      page = hits[0].page ?? "";
      return result(job());
    },
  }));
  assert.equal(run.stopReason, "finished");
  assert.equal(run.jobs.length, 1);
  assert.equal(page, "page text");
});

test("cannot open a URL the search did not return", async () => {
  let opened = 0;
  const script = [act("search_jobs", "ai"), act("fetch_page", "https://evil.example.net"), act("score_jobs"), act("finish")];
  const run = await runJobAgent(demoProfile, deps(script, {
    fetchPage: async () => {
      opened++;
      return "";
    },
  }));
  assert.equal(opened, 0);
  assert.equal(run.steps[1].ok, false);
  assert.equal(run.jobs.length, 1);
});

test("a reordered query is refused as a repeat", async () => {
  let searches = 0;
  const script = [act("search_jobs", "AI Shanghai"), act("search_jobs", "shanghai  ai"), act("finish")];
  await runJobAgent(demoProfile, deps(script, {
    search: async () => {
      searches++;
      return [hit("https://a.example.com/1")];
    },
  }));
  assert.equal(searches, 1);
});

test("finishing with unscored results forces scoring first", async () => {
  const run = await runJobAgent(demoProfile, deps([act("search_jobs", "ai"), act("finish")]));
  assert.deepEqual(run.steps.map((s) => [s.action, s.forced]), [["search_jobs", false], ["score_jobs", true], ["finish", false]]);
});

test("the step budget holds and the last step is spent on scoring", async () => {
  let n = 0;
  const run = await runJobAgent(
    demoProfile,
    deps([], { decide: async () => act("search_jobs", `query ${n++}`), search: async () => [hit(`https://a.example.com/${n}`)] }),
    { maxSteps: 4 },
  );
  assert.equal(run.steps.length, 4);
  assert.equal(run.steps[3].action, "score_jobs");
  assert.equal(run.stopReason, "step_limit");
});

test("a worse second scoring does not replace the first", async () => {
  let scorings = 0;
  let searches = 0;
  const script = [act("search_jobs", "a"), act("score_jobs"), act("search_jobs", "b"), act("score_jobs"), act("finish")];
  const run = await runJobAgent(demoProfile, deps(script, {
    search: async () => [hit(`https://a.example.com/${++searches}`)],
    score: async () => (scorings++ === 0 ? result(job()) : result()),
  }));
  assert.equal(scorings, 2);
  assert.equal(run.jobs.length, 1);
});

test("a broken search surfaces its error after three tries", async () => {
  let n = 0;
  await assert.rejects(
    runJobAgent(demoProfile, deps([], {
      decide: async () => act("search_jobs", `q${n++}`),
      search: async () => {
        throw new Error("No tavily API key.");
      },
    })),
    /No tavily API key/,
  );
  assert.equal(n, 3);
});

test("a model failure at the start is thrown; later it keeps the evidence", async () => {
  const fail = async () => {
    throw new Error("bad key");
  };
  await assert.rejects(runJobAgent(demoProfile, deps([], { decide: fail })), /bad key/);
  let n = 0;
  const run = await runJobAgent(demoProfile, deps([], { decide: async () => (n++ ? fail() : act("search_jobs", "ai")) }));
  assert.equal(run.stopReason, "errors");
  assert.equal(run.jobs.length, 1);
});

test("abort stops the run", async () => {
  const controller = new AbortController();
  await assert.rejects(
    runJobAgent(demoProfile, deps([act("search_jobs", "ai")]), { signal: controller.signal, onStep: () => controller.abort() }),
    { name: "AbortError" },
  );
});

test("the demo catches its planted fake link and degree mismatch", async () => {
  const run = await runJobAgent(demoProfile, demoDeps(0));
  assert.equal(run.stopReason, "finished");
  assert.equal(run.jobs.length, 2);
  assert.equal(run.dropped.noRealLink, 1);
  assert.match(run.steps[1].observation, /1 location\/degree mismatch/);
});

test("the fixed pipeline survives one failed query but not all", async () => {
  const base = {
    makeQueries: async () => ["ok", "bad"],
    score: async () => result(job()),
    search: async (q: string) => {
      if (q === "bad") throw new Error("down");
      return [hit("https://a.example.com/1")];
    },
  };
  assert.equal((await runFixedPipeline(demoProfile, base)).jobs.length, 1);
  await assert.rejects(runFixedPipeline(demoProfile, base, ["bad"]), /down/);
});
