import { matchPostings, MAX_MATCH } from "../../../lib/assist";
import { llmConfigFromHeaders } from "../../../lib/llm";
import type { Posting } from "../../../lib/posting";
import { BadRequest, handle, requireResume } from "../../../lib/route";

export const dynamic = "force-dynamic";

/** POST { resume, postings, wishes? } -> { matches }. */
export const POST = (request: Request) =>
  handle<{ resume: string; postings: Posting[]; wishes: string }>(request, async ({ resume, postings, wishes }) => {
    const text = requireResume(resume);
    if (!Array.isArray(postings) || !postings.length) throw new BadRequest("没有要匹配的岗位。");
    if (postings.length > MAX_MATCH) throw new BadRequest(`一次最多匹配 ${MAX_MATCH} 个岗位。`);
    return { matches: await matchPostings(text, postings, wishes ?? "", llmConfigFromHeaders(request.headers)) };
  });
