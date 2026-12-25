import type { Match } from "../../lib/assist";
import type { JobKind, Posting } from "../../lib/posting";
import type { Overlap } from "../../lib/screen";

export const KIND_LABEL: Record<JobKind, string> = { campus: "校招", intern: "实习", social: "社招", unknown: "" };
export const LEVEL_LABEL: Record<string, string> = { priority: "优先投", worth: "值得投", reach: "冲刺", skip: "不建议" };
export const levelTone = (level: string) => (level === "skip" ? "text-bad" : level === "reach" ? "text-warn" : "text-good");
export type Mark = "saved" | "applied" | "hidden";

interface Props {
  postings: Posting[];
  activeId: string;
  matches: Record<string, Match>;
  marks: Record<string, Mark>;
  overlaps: Map<string, Overlap>;
  onOpen: (id: string) => void;
}

export function JobList({ postings, activeId, matches, marks, overlaps, onOpen }: Props) {
  return (
    <ul>
      {postings.map((p) => {
        const match = matches[p.id];
        const overlap = overlaps.get(p.id);
        const total = overlap ? overlap.have.length + overlap.missing.length : 0;
        const facts = [p.company, p.location, KIND_LABEL[p.kind], p.minYears ? `${p.minYears} 年以上` : ""].filter(Boolean);
        return (
          <li key={p.id} className="border-b border-line">
            <button onClick={() => onOpen(p.id)} aria-current={p.id === activeId || undefined} className={`grid w-full grid-cols-[1fr_auto] gap-x-3 px-4 py-3 text-left hover:bg-wash ${p.id === activeId ? "bg-wash" : ""}`}>
              <span className="min-w-0 break-words font-medium">{p.title}</span>
              <span className="text-right text-sm tabular-nums">
                {match ? <span className={`font-semibold ${levelTone(match.level)}`}>{match.score} {LEVEL_LABEL[match.level]}</span>
                  : total > 0 ? <span className="text-muted">技能 {overlap!.have.length}/{total}</span> : null}
              </span>
              <span className="min-w-0 break-words text-sm text-muted">{facts.join(" · ")}</span>
              <span className="text-right text-sm text-muted">{marks[p.id] === "saved" ? "已收藏" : marks[p.id] === "applied" ? "已投" : p.postedAt.slice(5)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
