import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { caseUrl, frozenWeb, mean, measure, parseCases, type Case } from "../evals/lib";
import { job } from "./helpers";

const example = parseCases(readFileSync(new URL("../evals/cases.example.jsonl", import.meta.url), "utf8"));
const none = { noRealLink: 0, mismatch: 0, duplicate: 0 };

test("bad labels and duplicate ids are rejected with a line number", () => {
  const line = JSON.stringify(example[0]);
  assert.throws(() => parseCases(line.replace('"good"', '"great"')), /line 1: label/);
  assert.throws(() => parseCases(`${line}\n${line}`), /line 2: duplicate/);
});

test("frozen search works in Chinese and English and never leaks labels", async () => {
  const web = frozenWeb(example);
  assert.equal((await web.search("上海 Agent 开发"))[0].url, caseUrl("example-1"));
  const english = await web.search("senior melbourne");
  assert.equal(english[0].url, caseUrl("example-2"));
  assert.deepEqual(Object.keys(english[0]).sort(), ["snippet", "title", "url"]);
});

test("metrics count good, bad and invented links", () => {
  const cases = [["g1", "good"], ["g2", "good"], ["b1", "bad"]].map(([id, label]) => ({ ...example[0], id, label })) as Case[];
  const shown = (id: string, score: number) => job({ officialUrl: caseUrl(id), score });
  const out = measure(cases, { jobs: [shown("g1", 80), shown("b1", 70), shown("g2", 40)], dropped: { ...none, noRealLink: 1 } });
  assert.deepEqual(out, { recommended: 2, precision: 0.5, recall: 0.5, badShown: 1, inventedLinkRate: 0.25 });
  assert.equal(measure(cases, { jobs: [], dropped: none }).precision, null);
  assert.equal(mean([null, 1, 0]), 0.5);
});
