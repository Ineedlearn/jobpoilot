import { buildProfile, type ProfileInput } from "../../../lib/pipeline";
import { llmConfigFromHeaders } from "../../../lib/llm";
import { parseGithubUser, fetchGithubEvidence, evidenceToText } from "../../../lib/github";

export const dynamic = "force-dynamic";

/** POST /api/profile (ProfileInput, profileOnly?) -> { profile, masterResume }. */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);

  let body: ProfileInput & { profileOnly?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const hasResume = (body.resumeText?.trim().length ?? 0) >= 30;
  const hasFields = !!(body.github || body.school || body.projects || body.skills || body.targets);
  if (!hasResume && !hasFields) {
    return Response.json(
      { error: "Provide a résumé, or fields (GitHub / school / projects / skills / targets)." },
      { status: 400 },
    );
  }

  try {
    // Fetch real GitHub evidence when a link is given (grounds the profile).
    let githubEvidence: string | undefined;
    let githubNote: string | undefined;
    const ghUser = body.github ? parseGithubUser(body.github) : null;
    if (ghUser) {
      try {
        const token = request.headers.get("x-github-token") ?? process.env.GITHUB_TOKEN ?? undefined;
        const ev = await fetchGithubEvidence(ghUser, token);
        githubEvidence = evidenceToText(ev);
      } catch (e) {
        githubNote = `GitHub: ${e instanceof Error ? e.message : "could not fetch"}`;
        if (!hasResume && !body.school && !body.projects && !body.skills) {
          // GitHub was effectively the only signal — surface the failure.
          return Response.json({ error: githubNote }, { status: 502 });
        }
      }
    }

    const result = await buildProfile(body, llm, githubEvidence, body.profileOnly);
    return Response.json({ ...result, githubNote });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Failed to build profile" }, { status: 500 });
  }
}
