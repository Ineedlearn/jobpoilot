"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentStep, TokenUsage } from "../lib/agentLoop";
import { scoredToPosting } from "../lib/agentSearch";
import type { Interview, Match, Tailored } from "../lib/assist";
import { demoInterview, demoPostings, demoResume, demoTailored } from "../lib/demo";
import { readEvents } from "../lib/ndjson";
import type { MasterProfile, ScoredJob } from "../lib/pipeline";
import type { JobKind, Posting } from "../lib/posting";
import { applyFilters, CITY_NAMES, NO_FILTERS, skillOverlap, type Filters } from "../lib/screen";
import type { SourceResult } from "../lib/sources";
import { canonicalUrl } from "../lib/verify";
import { AgentTrace } from "./components/AgentTrace";
import { CONFIG_KEY, configHeaders, EMPTY_CONFIG, load, save, WORK_KEY, type Config } from "./components/config";
import { ImportDialog } from "./components/ImportDialog";
import { JobDetail } from "./components/JobDetail";
import { JobList, type Mark } from "./components/JobList";
import { ResumeDialog } from "./components/ResumeDialog";
import { SettingsDialog } from "./components/SettingsDialog";

interface Work {
  resume: string;
  wishes: string;
  marks: Record<string, Mark>;
  /** Imported or marked postings, kept so they survive a new search. */
  kept: Posting[];
}
const EMPTY_WORK: Work = { resume: "", wishes: "", marks: {}, kept: [] };
const TOP = 10;

type View = "all" | "saved" | "applied";
type Sort = "relevance" | "fit" | "date";
type AgentEvent =
  | { type: "step"; step: AgentStep }
  | { type: "result"; result: { jobs: ScoredJob[]; tokens?: TokenUsage } }
  | { type: "error"; error: string };

const fromAgent = (j: ScoredJob, id: string): Match => ({
  id, sub: j.sub, score: j.score, level: j.level, blockers: [], strengths: j.reasons ? [j.reasons] : [], gaps: j.gaps ? [j.gaps] : [], advice: "",
});

export default function Home() {
  const [config, setConfig] = useState<Config>(EMPTY_CONFIG);
  const [work, setWork] = useState<Work>(EMPTY_WORK);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);
  const [dialog, setDialog] = useState<"" | "resume" | "settings" | "import">("");

  const [query, setQuery] = useState("AI Agent");
  const [found, setFound] = useState<Posting[]>([]);
  const [report, setReport] = useState<SourceResult["report"]>([]);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("relevance");
  const [activeId, setActiveId] = useState("");

  const [matches, setMatches] = useState<Record<string, Match>>({});
  const [tailored, setTailored] = useState<Record<string, Tailored>>({});
  const [interviews, setInterviews] = useState<Record<string, Interview>>({});
  const [trace, setTrace] = useState<AgentStep[]>([]);
  const [tokens, setTokens] = useState<TokenUsage>();

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Saved work exists only in the browser, so it loads after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfig(load(CONFIG_KEY, EMPTY_CONFIG));
    setWork(load(WORK_KEY, EMPTY_WORK));
    setReady(true);
  }, []);

  function updateWork(next: Work) {
    setWork(next);
    if (!demo) save(WORK_KEY, next); // The example must never overwrite real work.
  }

  async function post<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, { method: "POST", headers: configHeaders(config), body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(data?.error ?? `请求失败（${res.status}）`);
    return data as T;
  }

  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "出错了，请重试");
    } finally {
      setBusy("");
    }
  }

  // ---- derived list ----
  const all = useMemo(() => {
    const byKey = new Map<string, Posting>();
    // Found first: a fresh copy wins over an older kept one.
    for (const p of [...found, ...work.kept]) {
      const key = canonicalUrl(p.url) ? `${canonicalUrl(p.url)}|${p.source === "Agent 搜索" ? p.title : ""}` : p.id;
      if (!byKey.has(key) && ![...byKey.values()].some((q) => q.id === p.id)) byKey.set(key, p);
    }
    return [...byKey.values()];
  }, [found, work.kept]);

  const overlaps = useMemo(() => new Map(work.resume ? all.map((p) => [p.id, skillOverlap(p, work.resume)]) : []), [all, work.resume]);

  const shown = useMemo(() => {
    const inView = all.filter((p) => (view === "all" ? work.marks[p.id] !== "hidden" : work.marks[p.id] === view));
    const list = applyFilters(inView, filters);
    if (sort === "relevance") return list;
    if (sort === "date") return list.toSorted((a, b) => b.postedAt.localeCompare(a.postedAt));
    // Matched jobs first by score, then by share of skills found in the résumé.
    const fit = (p: Posting) => {
      if (matches[p.id]) return 1000 + matches[p.id].score;
      const o = overlaps.get(p.id);
      return o ? o.have.length / (o.have.length + o.missing.length + 2) : 0;
    };
    return list.toSorted((a, b) => fit(b) - fit(a));
  }, [all, view, filters, sort, matches, overlaps, work.marks]);

  const active = all.find((p) => p.id === activeId);
  const sources = [...new Set(all.map((p) => p.source))];
  const hasResume = work.resume.length >= 30;
  const failed = report.filter((r) => r.error);
  const unmatched = shown.filter((p) => !matches[p.id]).slice(0, TOP);

  // ---- actions ----
  function putPostings(list: Posting[]) {
    const fresh = new Map(list.map((p) => [p.id, p]));
    setFound((f) => f.map((p) => fresh.get(p.id) ?? p));
    if (work.kept.some((p) => fresh.has(p.id))) updateWork({ ...work, kept: work.kept.map((p) => fresh.get(p.id) ?? p) });
  }

  const search = () =>
    run("search", async () => {
      const data = await post<SourceResult>("/api/sources", { query, boards: config.boards });
      setFound(data.postings);
      setReport(data.report);
      setView("all");
      setActiveId("");
    });

  async function streamAgent(body: unknown): Promise<ScoredJob[]> {
    setTrace([]);
    setTokens(undefined);
    const res = await fetch("/api/agent", { method: "POST", headers: configHeaders(config), body: JSON.stringify(body) });
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Agent 启动失败");
    let jobs: ScoredJob[] | null = null;
    await readEvents<AgentEvent>(res.body, (event) => {
      if (event.type === "step") setTrace((steps) => [...steps, event.step]);
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "result") {
        jobs = event.result.jobs;
        setTokens(event.result.tokens);
      }
    });
    if (!jobs) throw new Error("连接中断，请重试");
    return jobs;
  }

  /** Adds agent results, attaching scores to jobs already in the list. */
  function addAgentJobs(jobs: ScoredJob[], base: Posting[]) {
    const added: Posting[] = [];
    const scored: Record<string, Match> = {};
    for (const job of jobs) {
      const candidate = scoredToPosting(job);
      const target = base.find((p) => canonicalUrl(p.url) === canonicalUrl(candidate.url)) ?? candidate;
      if (target === candidate) added.push(candidate);
      scored[target.id] = fromAgent(job, target.id);
    }
    setFound([...added, ...base]);
    setMatches((m) => ({ ...m, ...scored }));
    setView("all");
    setSort("fit");
  }

  const askAgent = () =>
    run("agent", async () => {
      setTrace([]);
      const { profile } = await post<{ profile: MasterProfile }>("/api/profile", {
        resumeText: work.resume, targets: [work.wishes, `想找：${query}`].filter(Boolean).join("；"), profileOnly: true,
      });
      addAgentJobs(await streamAgent({ profile }), found);
    });

  const startDemo = () =>
    run("agent", async () => {
      setDemo(true);
      setWork({ ...EMPTY_WORK, resume: demoResume, wishes: "上海或墨尔本，Agent 开发" });
      setFound(demoPostings);
      setReport([]);
      setMatches({});
      setTailored({});
      setInterviews({});
      setActiveId("");
      addAgentJobs(await streamAgent({ demo: true }), demoPostings);
    });

  function leaveDemo() {
    setDemo(false);
    setWork(load(WORK_KEY, EMPTY_WORK));
    setFound([]);
    setTrace([]);
    setMatches({});
    setTailored({});
    setInterviews({});
    setActiveId("");
    setSort("relevance");
    setError("");
  }

  /** The full ad when it can be read, otherwise what we already have (still flagged as partial). */
  async function withDetail(list: Posting[]): Promise<Posting[]> {
    const full = await Promise.all(
      list.map((p) => (p.partial ? post<{ posting: Posting }>("/api/detail", { id: p.id }).then((r) => r.posting, () => p) : p)),
    );
    if (full.some((p, i) => p !== list[i])) putPostings(full);
    return full;
  }

  function open(id: string) {
    setActiveId(id);
    setError("");
    if (window.innerWidth < 1024) top.current?.scrollIntoView();
    const p = all.find((x) => x.id === id);
    if (p?.partial && !busy) {
      setBusy("detail");
      void withDetail([p]).finally(() => setBusy(""));
    }
  }

  const match = (list: Posting[]) =>
    run("match", async () => {
      if (demo) throw new Error("示例模式不调用模型。Agent 找到的两个岗位已有匹配结果。");
      const full = await withDetail(list);
      const data = await post<{ matches: Match[] }>("/api/match", { resume: work.resume, postings: full, wishes: work.wishes });
      if (!data.matches.length) throw new Error("模型没有返回结果，请重试。");
      setMatches((m) => ({ ...m, ...Object.fromEntries(data.matches.map((x) => [x.id, x])) }));
      if (list.length > 1) setSort("fit");
    });

  const tailor = (p: Posting, instruction: string) =>
    run(`tailor:${p.id}`, async () => {
      const result = demo ? demoTailored : await post<Tailored>("/api/tailor", { resume: work.resume, posting: (await withDetail([p]))[0], instruction });
      setTailored((t) => ({ ...t, [p.id]: result }));
    });

  const prepare = (p: Posting) =>
    run(`interview:${p.id}`, async () => {
      const result = demo ? demoInterview : await post<Interview>("/api/interview", { resume: work.resume, posting: (await withDetail([p]))[0] });
      setInterviews((t) => ({ ...t, [p.id]: result }));
    });

  const importJob = (text: string) =>
    run("import", async () => {
      const { posting } = await post<{ posting: Posting }>("/api/import", { text });
      updateWork({ ...work, kept: [posting, ...work.kept.filter((p) => p.id !== posting.id)] });
      setView("all");
      setFilters(NO_FILTERS);
      setActiveId(posting.id);
      setDialog("");
    });

  function setMark(p: Posting, mark: Mark | null) {
    const marks = { ...work.marks };
    if (mark) marks[p.id] = mark;
    else delete marks[p.id];
    const keep = mark === "saved" || mark === "applied" || p.id.startsWith("import:");
    const others = work.kept.filter((k) => k.id !== p.id);
    updateWork({ ...work, marks, kept: keep ? [p, ...others] : others });
    if (mark === "hidden") setActiveId("");
  }

  function saveResume(resume: string, wishes: string) {
    updateWork({ ...work, resume, wishes });
    // Old results describe the old résumé.
    setMatches({});
    setTailored({});
    setInterviews({});
    if (sort === "relevance") setSort("fit");
    setDialog("");
  }

  const needResume = () => setDialog("resume");
  const select = "field w-auto min-w-0 flex-1 sm:flex-none";

  return (
    <div ref={top} className="mx-auto min-h-dvh max-w-7xl lg:border-x lg:border-line">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h1 className="mr-auto text-lg font-semibold">job-pilot</h1>
        <button className="btn" onClick={() => setDialog("resume")} disabled={!ready || demo}>{hasResume ? "我的简历" : "填写简历"}</button>
        <button className="btn" onClick={() => { setError(""); setDialog("import"); }} disabled={!ready || demo}>导入岗位</button>
        <button className="btn" onClick={() => setDialog("settings")} disabled={!ready || demo}>设置</button>
      </header>

      {demo && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-wash px-4 py-3 text-sm">
          <p className="mr-auto">示例模式：公司、岗位和 AI 结果都是预设的，没有调用模型。链接校验和简历核对是真实运行的。</p>
          <button className="btn" onClick={leaveDemo} disabled={!!busy}>退出示例</button>
        </div>
      )}
      {error && dialog !== "import" && <p role="alert" className="border-b border-line px-4 py-3 text-sm text-bad">{error}</p>}

      <div className="lg:grid lg:grid-cols-[26rem_1fr]">
        <div className={`lg:block lg:border-r lg:border-line ${active ? "hidden" : ""}`}>
          {!demo && (
            <form className="flex flex-col gap-2 border-b border-line p-4" onSubmit={(e) => { e.preventDefault(); void search(); }}>
              <label htmlFor="q" className="text-sm font-medium">想找什么岗位</label>
              <input id="q" className="field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如：AI Agent" />
              <div className="flex gap-2">
                <button className="btn btn-main flex-1" disabled={!ready || !!busy || !query.trim()}>{busy === "search" ? "正在搜索官网…" : "搜公司官网"}</button>
                <button type="button" className="btn flex-1" disabled={!ready || !!busy} onClick={hasResume ? askAgent : needResume}>{busy === "agent" ? "Agent 工作中…" : "让 Agent 找"}</button>
              </div>
            </form>
          )}

          {(trace.length > 0 || busy === "agent") && <AgentTrace steps={trace} running={busy === "agent"} tokens={tokens} />}

          {report.length > 0 && (
            <details className="border-b border-line px-4 py-3 text-sm">
              <summary className={failed.length ? "text-warn" : "text-muted"}>
                {failed.length ? `${failed.length} 个网站读取失败，其余 ${report.length - failed.length} 个正常` : `已搜索 ${report.length} 个官网`}
              </summary>
              <ul className="mt-2 space-y-1">
                {report.map((r) => <li key={r.source} className="flex justify-between gap-3"><span>{r.source}</span><span className={r.error ? "text-bad" : "text-muted"}>{r.error ?? `${r.found} 个`}</span></li>)}
              </ul>
            </details>
          )}

          {all.length > 0 && (
            <>
              <div className="flex flex-col gap-2 border-b border-line p-4">
                <div className="flex flex-wrap gap-2">
                  <select aria-label="城市" className={select} value={filters.city} onChange={(e) => setFilters({ ...filters, city: e.target.value })}>
                    <option value="">全部城市</option>
                    {CITY_NAMES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <select aria-label="类型" className={select} value={filters.kind} onChange={(e) => setFilters({ ...filters, kind: e.target.value as JobKind | "" })}>
                    <option value="">全部类型</option>
                    <option value="campus">校招</option>
                    <option value="intern">实习</option>
                    <option value="social">社招</option>
                  </select>
                  <select aria-label="来源" className={select} value={sources.includes(filters.source) ? filters.source : ""} onChange={(e) => setFilters({ ...filters, source: e.target.value })}>
                    <option value="">全部来源</option>
                    {sources.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-accent" checked={filters.juniorOnly} onChange={(e) => setFilters({ ...filters, juniorOnly: e.target.checked })} />
                  只看应届可投（隐藏要求 2 年以上的和高级岗位）
                </label>
                <div className="flex flex-wrap gap-2">
                  <select aria-label="查看" className={select} value={view} onChange={(e) => setView(e.target.value as View)}>
                    <option value="all">全部岗位</option>
                    <option value="saved">已收藏</option>
                    <option value="applied">已投</option>
                  </select>
                  <select aria-label="排序" className={select} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                    <option value="relevance">按关键词</option>
                    <option value="fit" disabled={!hasResume}>按匹配度</option>
                    <option value="date">按日期</option>
                  </select>
                </div>
                {!demo && unmatched.length > 0 && (
                  <button className="btn" disabled={!!busy} onClick={hasResume ? () => void match(unmatched) : needResume}>
                    {busy === "match" ? "正在分析…" : hasResume ? `用简历匹配前 ${unmatched.length} 个` : "填写简历，匹配岗位"}
                  </button>
                )}
              </div>
              <p className="border-b border-line px-4 py-2 text-sm text-muted" role="status">{shown.length} 个岗位</p>
              {shown.length ? (
                <JobList postings={shown} activeId={activeId} matches={matches} marks={work.marks} overlaps={overlaps} onOpen={open} />
              ) : (
                <div className="p-4 text-sm">
                  <p className="mb-3">没有符合条件的岗位。</p>
                  <button className="btn" onClick={() => { setFilters(NO_FILTERS); setView("all"); }}>清除筛选</button>
                </div>
              )}
            </>
          )}
          {!all.length && !busy && report.length > 0 && <p className="p-4 text-sm">没有找到岗位。换个更短的关键词试试，例如“AI”或“算法”。</p>}
        </div>

        <main className={active ? "" : "hidden lg:block"}>
          {active ? (
            <JobDetail
              key={active.id} posting={active} hasResume={hasResume} overlap={overlaps.get(active.id)} match={matches[active.id]}
              tailored={tailored[active.id]} interview={interviews[active.id]} mark={work.marks[active.id]} busy={busy}
              onBack={() => setActiveId("")} onMark={(m) => setMark(active, m)} onMatch={() => void match([active])}
              onTailor={(text) => void tailor(active, text)} onInterview={() => void prepare(active)} onNeedResume={needResume}
            />
          ) : all.length > 0 && <p className="px-8 py-10 text-muted">选择一个岗位查看详情。</p>}
        </main>
        {!all.length && !active && !trace.length && !busy && (
          <section className="px-4 py-8 lg:col-start-2 lg:row-start-1 lg:px-8 lg:py-12">
            <h2 className="text-2xl font-semibold leading-snug">用你的简历，找到值得投的岗位</h2>
            <ol className="mt-5 max-w-[38rem] list-decimal space-y-2 pl-5">
              <li>填写简历。</li>
              <li>搜公司官网，或导入你在牛客、BOSS直聘、猎聘看到的岗位。</li>
              <li>筛选并匹配，再按心仪岗位改简历。</li>
            </ol>
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn btn-main" onClick={needResume} disabled={!ready}>{hasResume ? "查看简历" : "填写简历"}</button>
              <button className="btn" onClick={() => void startDemo()} disabled={!ready}>看示例（无需 Key）</button>
            </div>
          </section>
        )}
      </div>

      {dialog === "resume" && <ResumeDialog resume={work.resume} wishes={work.wishes} onSave={saveResume} onClose={() => setDialog("")} />}
      {dialog === "settings" && <SettingsDialog config={config} onClose={() => setDialog("")} onSave={(c) => { setConfig(c); save(CONFIG_KEY, c); setDialog(""); }} />}
      {dialog === "import" && <ImportDialog busy={busy === "import"} error={error} onImport={(t) => void importJob(t)} onClose={() => { setDialog(""); setError(""); }} />}
    </div>
  );
}
