import { runJobAgent, type AgentDeps, type TokenUsage } from "../../../lib/agentLoop";
import { llmDecider } from "../../../lib/decide";
import { demoDeps, demoProfile } from "../../../lib/demo";
import { fetchPage } from "../../../lib/fetchPage";
import { llmConfigFromHeaders } from "../../../lib/llm";
import { resultNote } from "../../../lib/note";
import { scoreAndRecommendJobs, type MasterProfile } from "../../../lib/pipeline";
import { searchConfigFromHeaders, searchWeb } from "../../../lib/search";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent { profile } or { demo: true }
 * Streams newline-delimited JSON: { type: "step" } events, then one "result" or "error".
 * Demo mode uses scripted decisions and fictional jobs; it calls no model and needs no key.
 */
export async function POST(request: Request) {
  let body: { profile?: MasterProfile; demo?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const profile = body.demo ? demoProfile : body.profile;
  if (!profile) return Response.json({ error: "Missing profile. Build your profile first." }, { status: 400 });

  const total: TokenUsage = { input: 0, output: 0 };
  const llm = {
    ...llmConfigFromHeaders(request.headers),
    onUsage: (used: TokenUsage) => {
      total.input += used.input;
      total.output += used.output;
    },
  };
  const searchCfg = searchConfigFromHeaders(request.headers);

  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const live: AgentDeps = {
    decide: llmDecider(llm),
    search: (query) => searchWeb(query, searchCfg, 8),
    fetchPage: (url) => fetchPage(url, abort.signal),
    score: (p, hits) => scoreAndRecommendJobs(p, hits, llm),
    usage: () => ({ ...total }),
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const run = await runJobAgent(profile, body.demo ? demoDeps() : live, {
          signal: abort.signal,
          onStep: (step) => send({ type: "step", step }),
        });
        send({ type: "result", result: { ...run, note: resultNote(run, llm.lang), tokens: total, demo: !!body.demo } });
      } catch (error) {
        send({ type: "error", error: error instanceof Error ? error.message : "Agent run failed" });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
