import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { POST as agentPost } from "../app/api/agent/route";
import { assertPublicUrl, fetchPage, htmlToText } from "../lib/fetchPage";
import { askJson, resolve } from "../lib/llm";
import { readEvents } from "../lib/ndjson";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.OPENAI_API_KEY;
});
const fakeFetch = (fn: (url: string) => Response) => {
  globalThis.fetch = (async (input: unknown) => fn(String(input))) as typeof fetch;
};
const callAgent = (body: string) => agentPost(new Request("http://test/api/agent", { method: "POST", body }));

test("private, IP and non-http addresses are refused", () => {
  for (const url of [
    "http://localhost/a", "http://localhost./", "http://127.0.0.1", "http://2130706433", "http://0x7f.1", "http://[::1]/",
    "http://169.254.169.254/latest", "http://db.internal", "http://intranet/", "file:///etc/passwd", "https://u:p@example.com",
  ]) {
    assert.throws(() => assertPublicUrl(url), /refused|Only http/, url);
  }
  assert.equal(assertPublicUrl("https://jobs.example.com/a").hostname, "jobs.example.com");
});

test("a redirect to a private host is not followed", async () => {
  const seen: string[] = [];
  fakeFetch((url) => {
    seen.push(url);
    return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } });
  });
  await assert.rejects(fetchPage("https://jobs.example.com/a"), /refused/);
  assert.equal(seen.length, 1);
});

test("page text drops scripts and prefers JobPosting data", () => {
  assert.equal(htmlToText("<style>x{}</style><p>Hello &amp; hi</p><script>bad()</script><p>Two</p>"), "Hello & hi\nTwo");
  const ld = JSON.stringify({ "@type": "JobPosting", title: "Agent Engineer", description: "&lt;p&gt;Python&lt;/p&gt;" });
  const text = htmlToText(`<script type="application/ld+json">${ld}</script><p>menu</p>`);
  assert.match(text, /Agent Engineer[\s\S]*Python/);
  assert.doesNotMatch(text, /menu|<p>/);
});

test("the server key is never paired with a caller-supplied endpoint", () => {
  process.env.OPENAI_API_KEY = "server-key";
  assert.throws(() => resolve({ provider: "openai", baseURL: "https://attacker.example" }), /own API key/);
  assert.equal(resolve({ provider: "openai", baseURL: "https://mine.example/v1", apiKey: "mine" }).apiKey, "mine");
  assert.equal(resolve({ provider: "openai" }).apiKey, "server-key");
});

test("token usage is reported for OpenAI-compatible providers", async () => {
  fakeFetch(() => Response.json({ choices: [{ message: { content: '{"a":1}' } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }));
  let used = { input: 0, output: 0 };
  await askJson({ prompt: "x", schema: {}, llm: { provider: "deepseek", apiKey: "k", onUsage: (u) => (used = u) } });
  assert.deepEqual(used, { input: 7, output: 3 });
});

test("events split mid-character are rebuilt", async () => {
  const bytes = new TextEncoder().encode('{"a":"岗位"}\n{"a":"b"}\n');
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    },
  });
  const events: { a: string }[] = [];
  await readEvents<{ a: string }>(body, (e) => events.push(e));
  assert.deepEqual(events, [{ a: "岗位" }, { a: "b" }]);
});

test("the agent route streams steps, then one result", async () => {
  const types: string[] = [];
  await readEvents<{ type: string }>((await callAgent('{"demo":true}')).body!, (e) => types.push(e.type));
  assert.deepEqual(types, [...Array<string>(6).fill("step"), "result"]);
});

test("the agent route rejects bad input", async () => {
  assert.equal((await callAgent("{}")).status, 400);
  assert.equal((await callAgent("nope")).status, 400);
});
