import { tailorForJob, type MasterProfile, type ScoredJob } from "../../../lib/pipeline";
import { llmConfigFromHeaders } from "../../../lib/llm";

export const dynamic = "force-dynamic";

/** POST /api/tailor { masterResume, profile, job, requirement? } -> TailorResult. */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);

  let body: { masterResume?: string; profile?: MasterProfile; job?: ScoredJob; requirement?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.masterResume || !body.profile || !body.job) {
    return Response.json({ error: "Missing masterResume, profile, or job." }, { status: 400 });
  }

  try {
    const result = await tailorForJob(body.masterResume, body.profile, body.job, llm, body.requirement);
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Tailoring failed" }, { status: 500 });
  }
}
