import { keywordHits, splitTerms } from "../screen";
import type { Posting } from "../posting";
import { fetchBoard, type Board } from "./boards";
import { searchTencent } from "./tencent";

/** Every board here was opened and returned jobs on 2026-12-25. Users can add more in settings. */
export const DEFAULT_BOARDS: Board[] = [
  { kind: "ashby", slug: "airwallex", name: "Airwallex" },
  { kind: "greenhouse", slug: "cultureamp", name: "Culture Amp" },
  { kind: "greenhouse", slug: "anthropic", name: "Anthropic" },
  { kind: "lever", slug: "binance", name: "Binance" },
];

const MAX_RESULTS = 200;

/** Reads what a user pastes: a careers URL from one of the three hosts, or "kind:slug". */
export function parseBoard(input: string): Board | null {
  const text = input.trim();
  const m =
    text.match(/(greenhouse)\.io\/(?:v1\/boards\/|embed\/job_board\?for=)?([\w-]+)/i) ??
    text.match(/(lever)\.co\/(?:v0\/postings\/)?([\w-]+)/i) ??
    text.match(/(ashby)hq\.com\/(?:posting-api\/job-board\/)?([\w-]+)/i) ??
    text.match(/^(greenhouse|lever|ashby):([\w-]+)$/i);
  if (!m) return null;
  return { kind: m[1].toLowerCase() as Board["kind"], slug: m[2], name: m[2] };
}

export interface SourceResult {
  postings: Posting[];
  /** One entry per site, so a broken one is visible rather than silently missing. */
  report: { source: string; found: number; error?: string }[];
}

/** Search every official source at once. One failing site never hides the others. */
export async function searchSources(query: string, boards: Board[] = DEFAULT_BOARDS): Promise<SourceResult> {
  const terms = splitTerms(query);
  if (!terms.length) throw new Error("请输入关键词，例如：AI Agent");
  const relevant = (p: Posting) => keywordHits(p.title, terms) > 0;

  const jobs: { source: string; run: () => Promise<Posting[]> }[] = [
    { source: "腾讯招聘", run: async () => (await searchTencent(query.trim())).filter((p) => keywordHits(`${p.title}\n${p.description}`, terms) > 0) },
    // Boards have no search parameter, so match titles; every ad's body mentions "AI" these days.
    ...boards.map((board) => ({ source: `${board.name}官网`, run: async () => (await fetchBoard(board)).filter(relevant) })),
  ];
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));

  const postings: Posting[] = [];
  const report = settled.map((s, i) => {
    if (s.status === "fulfilled") {
      postings.push(...s.value);
      return { source: jobs[i].source, found: s.value.length };
    }
    return { source: jobs[i].source, found: 0, error: s.reason instanceof Error ? s.reason.message : "读取失败" };
  });

  const unique = [...new Map(postings.map((p) => [p.id, p])).values()];
  const rank = new Map(unique.map((p) => [p.id, keywordHits(p.title, terms)]));
  unique.sort((a, b) => rank.get(b.id)! - rank.get(a.id)! || b.postedAt.localeCompare(a.postedAt));
  return { postings: unique.slice(0, MAX_RESULTS), report };
}
