import assert from "node:assert/strict";
import test from "node:test";
import { canonicalUrl, dedupeHits, rescore, verifyJobs } from "../lib/verify";
import { hit, job, result } from "./helpers";

test("jobs that differ only by query id stay separate", () => {
  const hits = [hit("https://x.example.com/job?jobId=1"), hit("https://x.example.com/job?jobId=2")];
  assert.equal(dedupeHits(hits).length, 2);
  assert.equal(verifyJobs(result(job({ officialUrl: hits[0].url })), hits).jobs[0].officialUrl, hits[0].url);
});

test("tracking params, param order, host case, slash and anchors do not matter", () => {
  assert.equal(
    canonicalUrl("https://X.example.com/Job/?b=2&utm_source=t&a=1#apply"),
    canonicalUrl("https://x.example.com/Job?a=1&b=2"),
  );
  assert.notEqual(canonicalUrl("https://x.example.com/#/job/1"), canonicalUrl("https://x.example.com/#/job/2"));
  assert.equal(canonicalUrl("javascript:alert(1)"), "");
});

test("invented and missing links are dropped", () => {
  const out = verifyJobs(
    result(job({ officialUrl: "https://a.example.com/made-up" }), job({ officialUrl: "" }), job()),
    [hit("https://a.example.com/1")],
  );
  assert.equal(out.jobs.length, 1);
  assert.equal(out.dropped.noRealLink, 2);
});

test("an invented official link is blanked when the platform link is real", () => {
  const url = "https://p.example.com/9";
  const out = verifyJobs(result(job({ officialUrl: "https://fake.example.com", platformUrl: url })), [hit(url)]);
  assert.equal(out.jobs[0].officialUrl, "");
  assert.equal(out.jobs[0].platformUrl, url);
});

test("mismatches and duplicates are dropped, two openings on one page are kept", () => {
  const out = verifyJobs(
    result(job({ locationMatch: "no" }), job({ degreeMatch: "no" }), job(), job({ id: "2" }), job({ id: "3", title: "Analyst" })),
    [hit("https://a.example.com/1")],
  );
  assert.deepEqual(out.jobs.map((j) => j.title), ["Engineer", "Analyst"]);
  assert.deepEqual(out.dropped, { noRealLink: 0, mismatch: 2, duplicate: 1 });
});

test("score and level come from clamped sub-scores, not the model's total", () => {
  const out = rescore(job({ score: 99, level: "priority", sub: { hard: 90, skill: -5, project: 10, pref: 5, realism: NaN } }));
  assert.equal(out.score, 40);
  assert.equal(out.level, "skip");
});

test("recommendations follow reassigned ids and forget dropped jobs", () => {
  const scored = result(job({ id: "x", locationMatch: "no" }), job({ id: "y" }));
  scored.recommendation = { safe: ["y", "x"], reach: ["ghost"], why: "" };
  const out = verifyJobs(scored, [hit("https://a.example.com/1")]);
  assert.deepEqual(out.recommendation.safe, [out.jobs[0].id]);
  assert.deepEqual(out.recommendation.reach, []);
});
