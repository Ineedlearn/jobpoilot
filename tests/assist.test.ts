import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { POST as importPost } from "../app/api/import/route";
import { POST as matchPost } from "../app/api/match/route";
import { cleanMatches, tailorToPosting } from "../lib/assist";
import { demoTailored } from "../lib/demo";
import { BOOKMARKLET, makeImported, readImport } from "../lib/importJob";
import { findUnsupported } from "../lib/truthCheck";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const AD = "Agent 开发工程师\n要求：Python，熟悉工具调用与评测，2027届，三年以上工作经验优先";
const call = (post: (r: Request) => Promise<Response>, body: unknown) => post(new Request("http://t/", { method: "POST", body: JSON.stringify(body) }));

test("BOSS and Liepin links are refused before any request is made", async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return new Response();
  }) as typeof fetch;
  for (const url of ["https://www.zhipin.com/job_detail/a.html", "https://liepin.com/job/1.shtml"]) {
    const res = await call(importPost, { text: url });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /不允许程序读取/);
  }
  assert.equal(requests, 0);
  assert.equal(readImport("https://notzhipin.com/x").type, "link");
});

test("a link is read and an unreadable one says what to do", async () => {
  globalThis.fetch = (async () => new Response(`<p>${AD}</p>`.repeat(3), { headers: { "content-type": "text/html" } })) as typeof fetch;
  const ok = await (await call(importPost, { text: "https://www.nowcoder.com/jobs/detail/1" })).json();
  assert.equal(ok.posting.source, "牛客");
  assert.equal(ok.posting.title, "Agent 开发工程师");
  globalThis.fetch = (async () => new Response("<div id=app></div>", { headers: { "content-type": "text/html" } })) as typeof fetch;
  const bad = await call(importPost, { text: "https://www.nowcoder.com/jobs/detail/2" });
  assert.equal(bad.status, 502);
  assert.match((await bad.json()).error, /直接粘贴/);
});

test("pasted text and bookmarklet clips import; repeats keep one id", () => {
  assert.equal(makeImported({ text: AD }).id, makeImported({ text: AD }).id);
  const clip = readImport(JSON.stringify({ jobPilot: 1, url: "https://www.zhipin.com/job_detail/a.html", title: "AI 工程师", text: AD }));
  assert.ok(clip.type === "posting" && clip.posting.source === "BOSS直聘" && clip.posting.title === "AI 工程师");
  assert.equal(makeImported({ text: AD, url: "javascript:alert(1)" }).url, "");
  assert.throws(() => readImport("太短"), /太短/);
});

test("the bookmarklet is valid JavaScript and makes no network request", () => {
  const code = decodeURIComponent(BOOKMARKLET.replace(/^javascript:/, ""));
  assert.doesNotThrow(() => new Function(code));
  assert.doesNotMatch(code, /fetch|XMLHttp|sendBeacon|cookie/);
});

test("new numbers and skills are flagged, rewording is not", () => {
  const original = "2025.02 - 2026.12 硕士\nPython、大模型\n- 编写 29 个测试，准确率 80%";
  assert.deepEqual(findUnsupported(original, "1. LLM 与 Python\n2. 29 个测试，准确率 80 %\n2025年2月 - 2026年12月"), { numbers: [], skills: [] });
  assert.deepEqual(findUnsupported(original, "Kubernetes，准确率 95%，服务 1,000 人"), { numbers: ["95%", "1000"], skills: ["Kubernetes"] });
  assert.deepEqual(demoTailored.unsupported, { numbers: ["35%"], skills: ["Docker"] });
});

test("matches: unknown ids dropped, blockers cap the score", () => {
  const batch = ["a", "b"].map((id) => ({ ...makeImported({ text: AD }), id }));
  const sub = { hard: 25, skill: 25, project: 25, pref: 15, realism: 10 };
  const entry = (id: string, blockers: string[]) => ({ id, sub, blockers, strengths: [], gaps: [], advice: "" });
  const out = cleanMatches([entry("a", ["要求博士"]), entry("ghost", []), entry("b", [])], batch);
  assert.deepEqual(out.map((m) => [m.id, m.score, m.level]), [["a", 49, "skip"], ["b", 100, "priority"]]);
});

test("tailoring checks the model's answer against the original", async () => {
  const answer = { resume: "Python、Rust", changes: [], covered: [], missing: [], questions: [] };
  globalThis.fetch = (async () => Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })) as typeof fetch;
  const out = await tailorToPosting("Python", makeImported({ text: AD }), "", { provider: "deepseek", apiKey: "k" });
  assert.deepEqual(out.unsupported.skills, ["Rust"]);
});

test("match route validates input", async () => {
  assert.equal((await call(matchPost, { resume: "短", postings: [] })).status, 400);
  assert.equal((await call(matchPost, { resume: "x".repeat(40), postings: Array(11).fill(makeImported({ text: AD })) })).status, 400);
});
