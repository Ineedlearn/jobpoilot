import { getDb } from "../../../db";
import {
  resumes,
  jobs,
  matches,
  applications,
  interviewPrep as interviewPrepTable,
} from "../../../db/schema";
import {
  parseResume,
  parseJob,
  matchResumeToJob,
  tailorResume,
  writeCoverLetter,
  generateInterviewPrep,
} from "../../../lib/agent";
import { llmConfigFromHeaders } from "../../../lib/llm";

// This route runs Claude (server-only) and must never be statically cached.
export const dynamic = "force-dynamic";

function userEmailFrom(request: Request): string {
  return request.headers.get("oai-authenticated-user-email") ?? "anonymous";
}

/**
 * POST /api/analyze
 * Body: { resume: string, jd: string }
 * Runs the full Phase-1 pipeline and returns every artifact. DB persistence is
 * best-effort — if the D1 binding is missing locally, results are still returned.
 */
export async function POST(request: Request) {
  let body: { resume?: string; jd?: string; requirement?: string };
  try {
    body = (await request.json()) as { resume?: string; jd?: string; requirement?: string };
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const resumeText = body.resume?.trim() ?? "";
  const jdText = body.jd?.trim() ?? "";
  const requirement = body.requirement?.trim() ?? "";

  if (resumeText.length < 30) {
    return Response.json({ error: "Please paste a fuller résumé (min ~30 chars)." }, { status: 400 });
  }
  if (jdText.length < 30) {
    return Response.json({ error: "Please paste a fuller job description (min ~30 chars)." }, { status: 400 });
  }

  // Optional "bring your own provider/key/model": used for this request only.
  const llm = llmConfigFromHeaders(request.headers);

  try {
    // 1. Parse résumé and JD in parallel.
    const [structuredResume, parsedJob] = await Promise.all([
      parseResume(resumeText, llm),
      parseJob(jdText, llm),
    ]);

    // 2. Match, then tailor + cover letter + interview prep in parallel.
    const match = await matchResumeToJob(structuredResume, parsedJob, llm);
    const [tailoredResume, coverLetter, prep] = await Promise.all([
      tailorResume(resumeText, parsedJob, llm, requirement),
      writeCoverLetter(structuredResume, parsedJob, llm, requirement),
      generateInterviewPrep(parsedJob, llm),
    ]);

    // 3. Best-effort persistence (never blocks the response).
    let saved = false;
    try {
      const email = userEmailFrom(request);
      const db = getDb();
      const [resumeRow] = await db
        .insert(resumes)
        .values({ userEmail: email, rawText: resumeText, structured: JSON.stringify(structuredResume) })
        .returning();
      const [jobRow] = await db
        .insert(jobs)
        .values({
          userEmail: email,
          source: "manual",
          title: parsedJob.title ?? null,
          company: parsedJob.company ?? null,
          location: parsedJob.location ?? null,
          rawText: jdText,
          parsed: JSON.stringify(parsedJob),
        })
        .returning();
      await db
        .insert(matches)
        .values({ resumeId: resumeRow.id, jobId: jobRow.id, score: match.score, analysis: JSON.stringify(match) });
      await db
        .insert(applications)
        .values({ resumeId: resumeRow.id, jobId: jobRow.id, tailoredResume, coverLetter, status: "draft" });
      await db
        .insert(interviewPrepTable)
        .values({ jobId: jobRow.id, questions: JSON.stringify(prep) });
      saved = true;
    } catch {
      // D1 not wired locally — fine for the MVP demo.
      saved = false;
    }

    return Response.json({
      saved,
      structuredResume,
      parsedJob,
      match,
      tailoredResume,
      coverLetter,
      interviewPrep: prep,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
