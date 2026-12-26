/** One job ad, in the same shape whatever site it came from. */
export type JobKind = "campus" | "intern" | "social" | "unknown";

export interface Posting {
  /** Stable across searches, so marks and results stay attached. */
  id: string;
  /** Where it came from, e.g. "腾讯招聘" or "手动导入". */
  source: string;
  company: string;
  title: string;
  location: string;
  url: string;
  description: string;
  /** YYYY-MM-DD, or "" when the site does not say. */
  postedAt: string;
  kind: JobKind;
  /** Minimum years of experience asked for; null when not stated. */
  minYears: number | null;
  /** True when the source's list omits part of the ad; load the detail before judging it. */
  partial?: boolean;
}

const CN_NUMBER: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

export function parseMinYears(text: string): number | null {
  const found: number[] = [];
  for (const m of text.matchAll(/([一两二三四五六七八九十]|\d{1,2})\s*(?:[-–~至到]\s*(?:[一两二三四五六七八九十]|\d{1,2})\s*)?年\s*(?:及)?(?:以上|以内)?[^，。；,;\n]{0,12}(?:经验|经历)/g)) {
    found.push(CN_NUMBER[m[1]] ?? Number(m[1]));
  }
  for (const m of text.matchAll(/(\d{1,2})\s*(?:\+|[-–]\s*\d{1,2}\+?|\s*or more)?\s*years?[^.;\n]{0,40}experience/gi)) {
    found.push(Number(m[1]));
  }
  // Several figures usually mean "5 years overall, 2 with X": the largest is the real bar.
  const usable = found.filter((n) => n <= 20);
  return usable.length ? Math.max(...usable) : null;
}

export function detectKind(title: string, text = ""): JobKind {
  if (/实习|\bintern(ship)?\b/i.test(title)) return "intern";
  if (/校招|校园招聘|应届|20\d\d\s*届|\d\d\s*届|\bcampus\b|\bnew grad|\bgraduate\b/i.test(title)) return "campus";
  // Body text is weaker evidence; "graduate degree" in English says nothing.
  if (/校园招聘|应届毕业生|20\d\d\s*届/.test(text)) return "campus";
  return parseMinYears(text) ? "social" : "unknown";
}

/** Accepts ISO strings, epoch milliseconds and 2026年12月14日. */
export function toDate(value: unknown): string {
  if (typeof value === "number") return new Date(value).toISOString().slice(0, 10);
  if (typeof value !== "string") return "";
  const cn = value.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (cn) return `${cn[1]}-${cn[2].padStart(2, "0")}-${cn[3].padStart(2, "0")}`;
  return value.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
}
