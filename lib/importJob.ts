/**
 * Bring in one job the user found themselves: a link, pasted text, or a clip
 * made by the bookmarklet on a page they opened.
 */
import { detectKind, parseMinYears, type Posting } from "./posting";

/** Sites that forbid or block automated reading. We do not fetch them at all. */
const NO_FETCH: [RegExp, string][] = [
  [/(^|\.)zhipin\.com$/, "BOSS直聘"],
  [/(^|\.)liepin\.com$/, "猎聘"],
];

export function blockedSite(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return NO_FETCH.find(([pattern]) => pattern.test(host))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Small, stable id so importing the same thing twice does not duplicate it. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const SITE_NAMES: [RegExp, string][] = [...NO_FETCH, [/(^|\.)nowcoder\.com$/, "牛客"], [/(^|\.)zhaopin\.com$/, "智联招聘"]];

export function makeImported(input: { text: string; url?: string; title?: string; company?: string; location?: string }): Posting {
  const text = input.text.trim().slice(0, 8000);
  if (text.length < 30) throw new Error("内容太短，请粘贴完整的岗位描述。");
  const url = /^https?:\/\//i.test(input.url ?? "") ? input.url!.trim() : "";
  const host = url ? new URL(url).hostname : "";
  const firstLine = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const title = (input.title?.trim() || firstLine).slice(0, 80);
  return {
    id: `import:${hash(url || text)}`,
    source: SITE_NAMES.find(([pattern]) => pattern.test(host))?.[1] ?? (host || "手动导入"),
    company: input.company?.trim() ?? "",
    title,
    location: input.location?.trim() ?? "",
    url,
    description: text,
    postedAt: "",
    kind: detectKind(title, text),
    minYears: parseMinYears(text),
  };
}

export type ImportInput = { type: "link"; url: string } | { type: "posting"; posting: Posting };

/** Works out what was pasted. */
export function readImport(raw: string): ImportInput {
  const text = raw.trim();
  if (/^https?:\/\/\S+$/i.test(text)) {
    const site = blockedSite(text);
    if (site) throw new Error(`${site}不允许程序读取页面。请打开这个岗位，用下面的书签复制，或直接粘贴岗位文字。`);
    return { type: "link", url: text };
  }
  if (text.startsWith("{")) {
    try {
      const clip = JSON.parse(text) as { jobPilot?: number; url?: string; title?: string; text?: string };
      if (clip.jobPilot === 1 && typeof clip.text === "string") {
        return { type: "posting", posting: makeImported({ text: clip.text, url: clip.url, title: clip.title }) };
      }
    } catch {
      // Not a clip; treat it as ordinary text.
    }
  }
  return { type: "posting", posting: makeImported({ text }) };
}

/**
 * Runs only when the user clicks it, on the page they are looking at. Copies the
 * selected text (or the visible page) to the clipboard and sends nothing anywhere.
 */
export const BOOKMARKLET =
  "javascript:" +
  encodeURIComponent(
    `(function(){var s=String(getSelection()).trim();var t=(s||document.body.innerText).slice(0,8000);var h=document.querySelector('h1');` +
      `var d=JSON.stringify({jobPilot:1,url:location.href,title:((h&&h.innerText)||document.title).trim().slice(0,80),text:t});` +
      `navigator.clipboard.writeText(d).then(function(){alert('已复制，回到 job-pilot 粘贴')},function(){prompt('按 Ctrl+C 复制',d)})})()`,
  );
