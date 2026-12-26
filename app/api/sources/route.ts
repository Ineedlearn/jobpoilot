import { BadRequest, handle } from "../../../lib/route";
import { DEFAULT_BOARDS, searchSources } from "../../../lib/sources";
import type { Board } from "../../../lib/sources/boards";

export const dynamic = "force-dynamic";
const MAX_BOARDS = 20;

/** POST { query, boards? } -> { postings, report }. Official sites only; needs no key. */
export const POST = (request: Request) =>
  handle<{ query: string; boards: Board[] }>(request, async ({ query, boards }) => {
    if (typeof query !== "string" || !query.trim()) throw new BadRequest("请输入关键词，例如：AI Agent");
    const extra = Array.isArray(boards) ? boards.filter((b) => ["greenhouse", "lever", "ashby"].includes(b?.kind)) : [];
    return searchSources(query, [...DEFAULT_BOARDS, ...extra].slice(0, MAX_BOARDS));
  });
