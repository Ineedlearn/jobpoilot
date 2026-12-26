import type { ScoredJob } from "../lib/pipeline";
import type { SearchHit } from "../lib/search";

export const LABELS = ["good", "maybe", "bad"] as const;
export type Label = (typeof LABELS)[number];

export interface Case {
  id: string;
  title: string;
  company: string;
  location: string;
  text: string;
  label: Label;
}

export const APPLY_SCORE = 65;
const SNIPPET = 160;

export function parseCases(jsonl: string): Case[] {
  const ids = new Set<string>();
  return jsonl.split("\n").flatMap((line, i) => {
    if (!line.trim()) return [];
    const fail = (why: string): never => {
      throw new Error(`cases line ${i + 1}: ${why}`);
    };
    let c = {} as Case;
    try {
      c = JSON.parse(line) as Case;
    } catch {
      fail("not valid JSON");
    }
    for (const key of ["id", "title", "company", "location", "text"] as const) {
      if (typeof c[key] !== "string" || !c[key].trim()) fail(`missing "${key}"`);
    }
    if (!LABELS.includes(c.label)) fail(`label must be one of ${LABELS.join(", ")}`);
    if (ids.has(c.id)) fail(`duplicate id "${c.id}"`);
    ids.add(c.id);
    return [c];
  });
}

export const caseUrl = (id: string) => `https://eval.example.com/job?jobId=${encodeURIComponent(id)}`;

/** Words for Latin text, character pairs for Chinese. */
function terms(text: string): Set<string> {
  const lower = text.toLowerCase();
  const out = new Set(lower.match(/[a-z0-9+#.]{2,}/g) ?? []);
  for (const run of lower.match(/[\u4e00-\u9fff]+/g) ?? []) {
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}

/** Search and page reading over the frozen case set, so both strategies see the same world. */
export function frozenWeb(cases: Case[]) {
  const docs = cases.map((c) => ({ c, terms: terms(`${c.title} ${c.company} ${c.location} ${c.text}`) }));
  return {
    async search(query: string, limit = 8): Promise<SearchHit[]> {
      const wanted = [...terms(query)];
      return docs
        .map(({ c, terms: have }) => ({ c, overlap: wanted.filter((t) => have.has(t)).length }))
        .filter((d) => d.overlap > 0)
        .sort((a, b) => b.overlap - a.overlap || a.c.id.localeCompare(b.c.id))
        .slice(0, limit)
        .map(({ c }) => ({
          title: `${c.title} - ${c.company}`,
          url: caseUrl(c.id),
          snippet: `${c.location}. ${c.text.slice(0, SNIPPET)}`,
        }));
    },
    async fetchPage(url: string): Promise<string> {
      const found = cases.find((c) => caseUrl(c.id) === url);
      if (!found) throw new Error("Page not found.");
      return `${found.title}\n${found.company}\n${found.location}\n${found.text}`;
    },
  };
}

export interface RunMetrics {
  recommended: number;
  /** Share of recommended jobs labelled good; null when nothing was recommended. */
  precision: number | null;
  /** Share of all good jobs that were recommended. */
  recall: number | null;
  badShown: number;
  /** Share of jobs the model returned without a real link, before filtering. */
  inventedLinkRate: number | null;
}

export function measure(
  cases: Case[],
  run: { jobs: ScoredJob[]; dropped: { noRealLink: number; mismatch: number; duplicate: number } },
): RunMetrics {
  const byUrl = new Map(cases.map((c) => [caseUrl(c.id), c]));
  const picked = new Set(
    run.jobs.filter((j) => j.score >= APPLY_SCORE).map((j) => byUrl.get(j.officialUrl || j.platformUrl)).filter((c): c is Case => !!c),
  );
  const count = (label: Label) => [...picked].filter((c) => c.label === label).length;
  const good = cases.filter((c) => c.label === "good").length;
  const returned = run.jobs.length + run.dropped.noRealLink + run.dropped.mismatch + run.dropped.duplicate;
  return {
    recommended: picked.size,
    precision: picked.size ? count("good") / picked.size : null,
    recall: good ? count("good") / good : null,
    badShown: count("bad"),
    inventedLinkRate: returned ? run.dropped.noRealLink / returned : null,
  };
}

/** Mean of the defined values; null when there are none. */
export function mean(values: (number | null)[]): number | null {
  const defined = values.filter((v): v is number => v !== null);
  return defined.length ? defined.reduce((a, b) => a + b, 0) / defined.length : null;
}
