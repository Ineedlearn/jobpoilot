import { tailorToPosting } from "../../../lib/assist";
import { llmConfigFromHeaders } from "../../../lib/llm";
import type { Posting } from "../../../lib/posting";
import { BadRequest, handle, requireResume } from "../../../lib/route";

export const dynamic = "force-dynamic";

/** POST { resume, posting, instruction? } -> Tailored. */
export const POST = (request: Request) =>
  handle<{ resume: string; posting: Posting; instruction: string }>(request, async ({ resume, posting, instruction }) => {
    const text = requireResume(resume);
    if (!posting?.description) throw new BadRequest("缺少岗位描述。");
    return tailorToPosting(text, posting, instruction ?? "", llmConfigFromHeaders(request.headers));
  });
