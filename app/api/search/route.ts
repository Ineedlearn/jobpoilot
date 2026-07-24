import { searchAdzuna } from "../../../lib/jobs";
import { suggestJobSearch } from "../../../lib/agent";
import { llmConfigFromHeaders } from "../../../lib/llm";

export const dynamic = "force-dynamic";

/**
 * POST /api/search
 * Body: { what?, where?, country?, resume? }
 * If `what` is empty and a résumé is given, keywords are derived from it via Claude.
 * Returns { what, where, jobs }.
 */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);

  let body: { what?: string; where?: string; country?: string; resume?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let what = body.what?.trim() ?? "";
  let where = body.where?.trim() ?? "";
  const country = body.country?.trim() || "us";
  const resume = body.resume?.trim() ?? "";

  try {
    // Derive keywords from the résumé when the user didn't type any.
    if (!what && resume.length >= 30) {
      const q = await suggestJobSearch(resume, llm);
      what = q.what;
      if (!where) where = q.where;
    }
    if (!what) {
      return Response.json(
        { error: "Enter search keywords, or paste a résumé so we can suggest them." },
        { status: 400 },
      );
    }

    const jobs = await searchAdzuna({ what, where, country });
    return Response.json({ what, where, country, jobs });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Search failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
