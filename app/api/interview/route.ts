import { interviewForPosting } from "../../../lib/assist";
import { llmConfigFromHeaders } from "../../../lib/llm";
import type { Posting } from "../../../lib/posting";
import { BadRequest, handle, requireResume } from "../../../lib/route";

export const dynamic = "force-dynamic";

/** POST { resume, posting } -> Interview. */
export const POST = (request: Request) =>
  handle<{ resume: string; posting: Posting }>(request, async ({ resume, posting }) => {
    const text = requireResume(resume);
    if (!posting?.description) throw new BadRequest("缺少岗位描述。");
    return interviewForPosting(text, posting, llmConfigFromHeaders(request.headers));
  });
