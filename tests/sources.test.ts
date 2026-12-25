import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { agentSearch } from "../lib/agentSearch";
import { parseMinYears, detectKind } from "../lib/posting";
import { applyFilters, keywordHits, NO_FILTERS, skillOverlap, skillsIn } from "../lib/screen";
import { parseBoard, searchSources } from "../lib/sources";
import { clearCache } from "../lib/sources/http";
import type { Board } from "../lib/sources/boards";
import { ashby, greenhouse, lever, tencentList } from "./fixtures";

const boards: Board[] = [
  { kind: "greenhouse", slug: "x", name: "G" },
  { kind: "lever", slug: "x", name: "L" },
  { kind: "ashby", slug: "x", name: "A" },
];
const realFetch = globalThis.fetch;
function serve(down = "") {
  clearCache();
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    if (down && url.includes(down)) return new Response("", { status: 503 });
    const body = url.includes("tencent") ? tencentList : url.includes("greenhouse") ? greenhouse : url.includes("lever") ? lever : ashby;
    return Response.json(body);
  }) as typeof fetch;
}
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("all sources normalise to one shape", async () => {
  serve();
  const { postings, report } = await searchSources("AI Agent", boards);
  const byId = Object.fromEntries(postings.map((p) => [p.id, p]));
  assert.deepEqual(report.map((r) => [r.source, r.found]), [["腾讯招聘", 3], ["G官网", 1], ["L官网", 1], ["A官网", 1]]);
  assert.equal(byId["tencent:1"].postedAt, "2026-12-05");
  assert.equal(byId["tencent:1"].minYears, 2);
  assert.equal(byId["tencent:1"].partial, true);
  assert.equal(byId["tencent:2"].kind, "intern");
  assert.match(byId["tencent:2"].url, /myworkdayjobs/);
  assert.equal(byId["tencent:3"].minYears, 0);
  assert.equal(byId["tencent:3"].url, "https://careers.tencent.com/jobdesc.html?postId=3");
  assert.equal(byId["greenhouse:x:7"].description, "Python & SQL");
  assert.equal(byId["lever:x:l1"].minYears, 5);
  assert.equal(byId["lever:x:l1"].location, "Asia / Hong Kong");
  assert.equal(byId["ashby:x:a1"].location, "Singapore / CN - Shanghai");
});

test("one broken site is reported and does not hide the rest", async () => {
  serve("lever");
  const { postings, report } = await searchSources("AI", boards);
  assert.ok(postings.length > 0);
  assert.equal(report.find((r) => r.source === "L官网")?.error, "HTTP 503");
});

test("a changed Tencent response is an error, not an empty result", async () => {
  clearCache();
  globalThis.fetch = (async () => Response.json({ Code: 500 })) as typeof fetch;
  const { report } = await searchSources("AI", []);
  assert.match(report[0].error ?? "", /格式变了/);
});

test("the agent can search official sites without a search key", async () => {
  serve();
  const hits = await agentSearch("AI Agent", { provider: "tavily" }, boards);
  assert.equal(hits.length, 6);
  assert.ok(hits[0].page);
});

test("filters: city in title, junior, kind", async () => {
  serve();
  const { postings } = await searchSources("AI Agent", boards);
  const ids = (f: object) => applyFilters(postings, { ...NO_FILTERS, ...f }).map((p) => p.id).sort();
  assert.deepEqual(ids({ city: "深圳" }), ["tencent:1", "tencent:3"]);
  assert.deepEqual(ids({ city: "上海" }), ["ashby:x:a1"]);
  assert.deepEqual(ids({ kind: "campus" }), ["greenhouse:x:7"]);
  assert.deepEqual(ids({ juniorOnly: true }), ["ashby:x:a1", "greenhouse:x:7", "tencent:2", "tencent:3"]);
});

test("words are matched whole and synonyms count", () => {
  assert.deepEqual(skillsIn("great opportunity in our community, trust us, emails"), []);
  assert.deepEqual(skillsIn("精通Python、C++，熟悉 Vue3 和 MySQL"), ["Python", "C++", "SQL", "Vue"]);
  assert.equal(keywordHits("Email Marketer", ["ai"]), 0);
  assert.equal(keywordHits("智能体平台工程师", ["agent"]), 1);
});

test("years and job kind", () => {
  const cases: [string, number | null][] = [["三年以上工作经验", 3], ["3-5年相关经验", 3], ["5+ years of experience", 5], ["10 years or more experience", 10], ["成立 20 年的公司", null], ["2-4 years' industry experience", 2]];
  for (const [text, years] of cases) assert.equal(parseMinYears(text), years, text);
  assert.equal(detectKind("Internal Tools Engineer"), "unknown");
  assert.equal(detectKind("Agent 开发 2027届"), "campus");
  assert.equal(detectKind("Engineer", "a graduate degree"), "unknown");
});

test("overlap separates present and missing skills", async () => {
  serve();
  const { postings } = await searchSources("Graduate AI", boards);
  assert.deepEqual(skillOverlap(postings.find((p) => p.id === "greenhouse:x:7")!, "我会 Python"), { have: ["Python"], missing: ["SQL"] });
});

test("board links are recognised", () => {
  assert.deepEqual(parseBoard("https://jobs.lever.co/canva/123"), { kind: "lever", slug: "canva", name: "canva" });
  assert.equal(parseBoard("https://job-boards.greenhouse.io/anthropic")?.slug, "anthropic");
  assert.equal(parseBoard("https://jobs.ashbyhq.com/airwallex")?.kind, "ashby");
  assert.equal(parseBoard("https://example.com/jobs"), null);
});
