import { interviewPlan, type MasterProfile, type ScoredJob } from "../../../lib/pipeline";
import { llmConfigFromHeaders } from "../../../lib/llm";

export const dynamic = "force-dynamic";

/** POST /api/interview { profile, job } -> InterviewPlan. */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);

  let body: { profile?: MasterProfile; job?: ScoredJob };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.profile || !body.job) {
    return Response.json({ error: "Missing profile or job." }, { status: 400 });
  }

  try {
    const result = await interviewPlan(body.profile, body.job, llm);
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Interview prep failed" }, { status: 500 });
  }
}
