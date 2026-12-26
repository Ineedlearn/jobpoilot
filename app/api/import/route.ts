import { fetchPage } from "../../../lib/fetchPage";
import { makeImported, readImport } from "../../../lib/importJob";
import { BadRequest, handle } from "../../../lib/route";

export const dynamic = "force-dynamic";

/** POST { text } -> { posting }. text is a link, a pasted ad, or a bookmarklet clip. */
export const POST = (request: Request) =>
  handle<{ text: string }>(request, async ({ text }) => {
    let input: ReturnType<typeof readImport>;
    try {
      input = readImport(typeof text === "string" ? text : "");
    } catch (error) {
      throw new BadRequest(error instanceof Error ? error.message : "无法识别");
    }
    if (input.type === "posting") return { posting: input.posting };
    try {
      const page = await fetchPage(input.url);
      const title = page.match(/^Title: (.+)$/m)?.[1];
      return { posting: makeImported({ text: page, url: input.url, title }) };
    } catch (error) {
      throw new Error(`读不到这个页面（${error instanceof Error ? error.message : "未知原因"}）。请把岗位文字直接粘贴进来。`);
    }
  });
