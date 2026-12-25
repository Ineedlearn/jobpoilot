import { BadRequest, handle } from "../../../lib/route";
import { tencentDetail } from "../../../lib/sources/tencent";

export const dynamic = "force-dynamic";

/** POST { id } -> { posting }. Fills in the parts a source leaves out of its list. */
export const POST = (request: Request) =>
  handle<{ id: string }>(request, async ({ id }) => {
    const posting = typeof id === "string" ? await tencentDetail(id) : null;
    if (!posting) throw new BadRequest("这个来源没有更多详情");
    return { posting };
  });
