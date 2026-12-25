import { useState } from "react";
import type { Interview, Match, Tailored } from "../../lib/assist";
import type { Posting } from "../../lib/posting";
import type { Overlap } from "../../lib/screen";
import { KIND_LABEL, LEVEL_LABEL, levelTone, type Mark } from "./JobList";

type Tab = "ad" | "match" | "tailor" | "interview";
const TABS: [Tab, string][] = [["ad", "岗位"], ["match", "匹配"], ["tailor", "改简历"], ["interview", "面试"]];

const SUBS = [["hard", "硬性条件", 25], ["skill", "技能", 25], ["project", "项目证据", 25], ["pref", "意向", 15], ["realism", "可行性", 10]] as const;

function Items({ title, items, tone = "" }: { title: string; items: string[]; tone?: string }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className={`mb-1 font-medium ${tone}`}>{title}</h3>
      <ul className="list-disc space-y-1 pl-5">{items.map((s, i) => <li key={i}>{s}</li>)}</ul>
    </section>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  posting: Posting;
  hasResume: boolean;
  overlap?: Overlap;
  match?: Match;
  tailored?: Tailored;
  interview?: Interview;
  mark?: Mark;
  busy: string;
  onBack: () => void;
  onMark: (mark: Mark | null) => void;
  onMatch: () => void;
  onTailor: (instruction: string) => void;
  onInterview: () => void;
  onNeedResume: () => void;
}

export function JobDetail(props: Props) {
  const { posting: p, hasResume, overlap, match, tailored, interview, mark, busy } = props;
  const [tab, setTab] = useState<Tab>("ad");
  const [instruction, setInstruction] = useState("");
  const [copied, setCopied] = useState("");
  const toggle = (value: Mark) => props.onMark(mark === value ? null : value);
  const facts = [p.company, p.location, KIND_LABEL[p.kind], p.minYears ? `${p.minYears} 年以上经验` : "", p.postedAt && `更新于 ${p.postedAt}`, p.source].filter(Boolean);

  const action = (key: string, label: string, again: string, done: boolean, run: () => void) => (
    <button className={`btn self-start ${done ? "" : "btn-main"}`} disabled={!!busy} onClick={hasResume ? run : props.onNeedResume}>
      {busy === key ? "正在生成…" : !hasResume ? "先填写简历" : done ? again : label}
    </button>
  );

  return (
    <article className="px-4 py-5 lg:px-8">
      <button className="btn mb-4 lg:hidden" onClick={props.onBack}>← 返回列表</button>
      <h2 className="text-xl font-semibold leading-snug">{p.title}</h2>
      <p className="mt-1 break-words text-sm text-muted">{facts.join(" · ")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {p.url && <a className="btn btn-main" href={p.url} target="_blank" rel="noreferrer">打开原页面</a>}
        <button className="btn" aria-pressed={mark === "saved"} onClick={() => toggle("saved")}>{mark === "saved" ? "取消收藏" : "收藏"}</button>
        <button className="btn" aria-pressed={mark === "applied"} onClick={() => toggle("applied")}>{mark === "applied" ? "取消已投" : "标记已投"}</button>
        <button className="btn" onClick={() => toggle("hidden")}>不感兴趣</button>
      </div>

      <div className="mt-6 flex gap-5 border-b border-line" role="group" aria-label="岗位内容">
        {TABS.map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`-mb-px min-h-11 border-b-2 text-sm ${tab === id ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink"}`}>{label}</button>
        ))}
      </div>

      <div className="flex max-w-[44rem] flex-col gap-5 py-5 text-[0.9375rem]">
        {tab !== "ad" && p.partial && <p className="text-sm text-warn">没能读到完整的岗位要求，结果只依据部分内容。</p>}
        {tab === "ad" && (
          <>
            {overlap && overlap.have.length + overlap.missing.length > 0 && (
              <div className="text-sm">
                {overlap.have.length > 0 && <p><span className="text-good">简历里有：</span>{overlap.have.join("、")}</p>}
                {overlap.missing.length > 0 && <p><span className="text-warn">简历里没提到：</span>{overlap.missing.join("、")}</p>}
              </div>
            )}
            {busy === "detail" && <p className="text-sm text-muted">正在读取完整要求…</p>}
            {p.partial && busy !== "detail" && <p className="text-sm text-warn">这里只有部分内容，完整要求请打开原页面。</p>}
            <p className="whitespace-pre-wrap break-words">{p.description || "没有岗位描述，请打开原页面查看。"}</p>
          </>
        )}

        {tab === "match" && (
          <>
            {match && (
              <>
                <p><span className={`text-2xl font-semibold tabular-nums ${levelTone(match.level)}`}>{match.score}</span> <span className={levelTone(match.level)}>{LEVEL_LABEL[match.level]}</span></p>
                <p>{match.advice}</p>
                <Items title="不满足的硬性条件" items={match.blockers} tone="text-bad" />
                <Items title="优势" items={match.strengths} />
                <Items title="差距" items={match.gaps} />
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
                  {SUBS.map(([key, label, max]) => <div key={key} className="contents"><dt className="text-muted">{label}</dt><dd>{match.sub[key]} / {max}</dd></div>)}
                </dl>
                <p className="text-sm text-muted">分数是 AI 的判断，用来排序，不代表录取概率。</p>
              </>
            )}
            {action("match", "分析匹配度", "重新分析", !!match, props.onMatch)}
          </>
        )}

        {tab === "tailor" && (
          <>
            <label className="flex flex-col gap-1 text-sm">特别要求（可选）
              <input className="field" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="例如：压缩到一页，突出 Agent 项目" />
            </label>
            {action(`tailor:${p.id}`, "按这个岗位改简历", "重新修改", !!tailored, () => props.onTailor(instruction))}
            {tailored && (
              <>
                {tailored.unsupported.numbers.length + tailored.unsupported.skills.length > 0 ? (
                  <div role="alert" className="border-l-4 border-bad bg-wash px-4 py-3">
                    <p className="font-medium text-bad">这些内容在原简历里找不到，请核对或删除</p>
                    {tailored.unsupported.skills.length > 0 && <p>技能：{tailored.unsupported.skills.join("、")}</p>}
                    {tailored.unsupported.numbers.length > 0 && <p>数字：{tailored.unsupported.numbers.join("、")}</p>}
                  </div>
                ) : <p className="text-sm text-muted">没有发现新增的数字或技能。其他表述仍请自己核对一遍。</p>}
                <section>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="mr-auto font-medium">改后的简历</h3>
                    <button className="btn" onClick={() => navigator.clipboard.writeText(tailored.resume).then(() => setCopied("已复制"), () => setCopied("复制失败，请手动选择文字"))}>复制</button>
                    <button className="btn" onClick={() => download(`简历-${p.company || "岗位"}.md`.replace(/[\\/:*?"<>|\s]+/g, "-"), tailored.resume)}>下载</button>
                  </div>
                  <p role="status" className="text-sm text-muted empty:hidden">{copied}</p>
                  <pre className="whitespace-pre-wrap break-words rounded-md bg-wash p-4 font-sans text-sm">{tailored.resume}</pre>
                </section>
                {tailored.changes.length > 0 && (
                  <section>
                    <h3 className="mb-2 font-medium">主要改动</h3>
                    <ul className="space-y-4">
                      {tailored.changes.map((c, i) => <li key={i}><p className="text-muted line-through">{c.before}</p><p>{c.after}</p><p className="text-sm text-muted">{c.why}</p></li>)}
                    </ul>
                  </section>
                )}
                <Items title="岗位要求，但简历没有证据" items={tailored.missing} tone="text-warn" />
                <Items title="补充这些信息会更有说服力" items={tailored.questions} />
              </>
            )}
          </>
        )}

        {tab === "interview" && (
          <>
            {action(`interview:${p.id}`, "准备这场面试", "重新生成", !!interview, props.onInterview)}
            {interview && (
              <>
                <section><h3 className="mb-1 font-medium">60 秒自我介绍</h3><p className="whitespace-pre-wrap">{interview.intro}</p></section>
                <section>
                  <h3 className="mb-1 font-medium">可能的问题</h3>
                  {interview.questions.map((q, i) => (
                    <details key={i} className="border-b border-line py-2"><summary>{q.question}</summary><p className="mt-2 text-sm text-muted">{q.why}</p><p className="mt-1 whitespace-pre-wrap">{q.outline}</p></details>
                  ))}
                </section>
                {interview.weakSpots.length > 0 && <section><h3 className="mb-1 font-medium">短板怎么答</h3>{interview.weakSpots.map((w, i) => <p key={i} className="mb-2"><b className="font-medium">{w.risk}：</b>{w.answer}</p>)}</section>}
                <Items title="可以反问" items={interview.askThem} />
              </>
            )}
          </>
        )}
      </div>
    </article>
  );
}
