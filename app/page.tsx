"use client";

import { useEffect, useState } from "react";
import { extractText, ACCEPTED_FILES } from "../lib/parseFile";
import { readEvents } from "../lib/ndjson";
import type { AgentStep, TokenUsage } from "../lib/agentLoop";
import { demoProfile } from "../lib/demo";
import { AgentTrace } from "./AgentTrace";

const CFG_STORAGE = "job-pilot:config";

type Provider = "anthropic" | "deepseek" | "openai";
type SearchProvider = "tavily" | "serper";
type OutLang = "zh" | "en";

const PROVIDERS: { id: Provider; label: string; hint: string; needsBaseURL?: boolean }[] = [
  { id: "anthropic", label: "Claude", hint: "claude-opus-4-8" },
  { id: "deepseek", label: "DeepSeek", hint: "deepseek-chat" },
  { id: "openai", label: "OpenAI 兼容", hint: "gpt-4o-mini", needsBaseURL: true },
];

// ---- types mirroring the API ----
interface MasterProfile {
  name?: string;
  education: { school: string; degree?: string; major?: string; period?: string }[];
  gradTime?: string;
  skills: string[];
  projectEvidence: { name: string; stack: string[]; role: string; evidence: string; gaps: string }[];
  internships: { org: string; role: string; period?: string; highlights: string[] }[];
  interests: string[];
  targetLocations: string[];
  hardConstraints: string[];
  strengths: string[];
  weaknesses: string[];
  avoidDirections: string[];
  recommendDirections: string[];
}
interface ScoredJob {
  id: string;
  company: string;
  title: string;
  location: string;
  employmentType: string;
  recruitType: string;
  gradYear: string;
  postedOrUpdated: string;
  responsibilities: string[];
  mustHave: string[];
  niceToHave: string[];
  officialUrl: string;
  platformUrl: string;
  source: string;
  stillOpen: string;
  score: number;
  sub: { hard: number; skill: number; project: number; pref: number; realism: number };
  level: string;
  reasons: string;
  gaps: string;
}
interface JobsResult {
  jobs: ScoredJob[];
  recommendation: { safe: string[]; reach: string[]; why: string };
  queries: string[];
  note: string;
  tokens?: TokenUsage;
}
type SearchMode = "agent" | "fixed";
type AgentEvent = { type: "step"; step: AgentStep } | { type: "result"; result: JobsResult } | { type: "error"; error: string };
interface TailorResult {
  tailoredResume: string;
  changeList: string[];
  keywordCoverage: { covered: string[]; missing: string[] };
  gaps: string[];
  suggestedFilename: string;
  projectBoost: { beforeApply: string[]; beforeInterview: string[]; mentionInInterview: string[]; notWorth: string[] };
}
interface InterviewPlan {
  selfIntroCN: string;
  selfIntroEN: string;
  topProjects: { project: string; followups: string[] }[];
  techQuestions: string[];
  hrQuestions: string[];
  whyCompany: string;
  weaknessAnswers: { weakness: string; answer: string }[];
  learningPlan: string[];
  questionsToAsk: string[];
}

const STEPS = ["档案", "搜岗", "定制", "面试", "授权"];

const LEVEL_LABEL: Record<string, string> = {
  priority: "优先投递",
  worth: "值得投递",
  reach: "冲刺",
  skip: "暂不建议",
};
function levelColor(level: string) {
  if (level === "priority") return "text-green-600";
  if (level === "worth") return "text-emerald-600";
  if (level === "reach") return "text-amber-600";
  return "text-red-600";
}
function scoreColor(s: number) {
  if (s >= 80) return "text-green-600";
  if (s >= 65) return "text-emerald-600";
  if (s >= 50) return "text-amber-600";
  return "text-red-600";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res((reader.result as string).split(",")[1] ?? "");
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

function Chips({ items, tone }: { items: string[]; tone?: string }) {
  if (!items?.length) return <span className="text-black/40 dark:text-white/40 text-sm">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((s, i) => (
        <span key={i} className={`text-xs px-2 py-0.5 rounded-full border border-black/15 dark:border-white/20 ${tone ?? ""}`}>
          {s}
        </span>
      ))}
    </div>
  );
}

export default function Home() {
  const [step, setStep] = useState(0);
  const [outLang, setOutLang] = useState<OutLang>("zh");

  // config
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [searchProvider, setSearchProvider] = useState<SearchProvider>("tavily");
  const [searchKey, setSearchKey] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [savedCfg, setSavedCfg] = useState(false);
  const providerMeta = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  // step 1: profile input
  const [tab, setTab] = useState<"resume" | "fields">("resume");
  const [resumeText, setResumeText] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [fields, setFields] = useState({ github: "", school: "", major: "", gradTime: "", projects: "", internships: "", skills: "", targets: "" });
  const [profile, setProfile] = useState<MasterProfile | null>(null);
  const [masterResume, setMasterResume] = useState("");
  const [githubNote, setGithubNote] = useState<string | undefined>(undefined);

  // step 2: jobs
  const [jobsResult, setJobsResult] = useState<JobsResult | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<SearchMode>("agent");
  const [trace, setTrace] = useState<AgentStep[]>([]);
  const [demo, setDemo] = useState(false);

  // step 3/4 caches keyed by job id
  const [requirement, setRequirement] = useState("");
  const [tailorMap, setTailorMap] = useState<Record<string, TailorResult>>({});
  const [interviewMap, setInterviewMap] = useState<Record<string, InterviewPlan>>({});
  const [activeJob, setActiveJob] = useState<string>("");

  // step 5
  const [approved, setApproved] = useState(false);
  const [approveChecked, setApproveChecked] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CFG_STORAGE);
      if (raw) {
        const c = JSON.parse(raw);
        // Saved settings exist only in the browser, so they load after hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (c.provider) setProvider(c.provider);
        if (c.apiKey) { setApiKey(c.apiKey); setSavedCfg(true); }
        if (c.model) setModel(c.model);
        if (c.baseURL) setBaseURL(c.baseURL);
        if (c.searchProvider) setSearchProvider(c.searchProvider);
        if (c.searchKey) setSearchKey(c.searchKey);
        if (c.githubToken) setGithubToken(c.githubToken);
        if (c.outLang) setOutLang(c.outLang);
      }
    } catch {}
  }, []);

  function persist(extra?: Record<string, unknown>) {
    localStorage.setItem(
      CFG_STORAGE,
      JSON.stringify({ provider, apiKey: apiKey.trim(), model: model.trim(), baseURL: baseURL.trim(), searchProvider, searchKey: searchKey.trim(), githubToken: githubToken.trim(), outLang, ...extra }),
    );
    setSavedCfg(!!apiKey.trim());
  }

  function headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    h["x-llm-provider"] = provider;
    h["x-output-lang"] = outLang;
    if (apiKey.trim()) h["x-llm-api-key"] = apiKey.trim();
    if (model.trim()) h["x-llm-model"] = model.trim();
    if (baseURL.trim()) h["x-llm-base-url"] = baseURL.trim();
    h["x-search-provider"] = searchProvider;
    if (searchKey.trim()) h["x-search-api-key"] = searchKey.trim();
    if (githubToken.trim()) h["x-github-token"] = githubToken.trim();
    return h;
  }

  async function post<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "请求失败");
    return data as T;
  }

  async function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    setParsing(true);
    try {
      if (file.type.startsWith("image/")) {
        const imageBase64 = await fileToBase64(file);
        const data = await post<{ text: string }>("/api/parse-image", { imageBase64, mediaType: file.type });
        setResumeText(data.text);
      } else {
        setResumeText(await extractText(file));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "文件解析失败");
    } finally {
      setParsing(false);
    }
  }

  async function buildProfile() {
    setBusy(true);
    setError(null);
    try {
      const input = tab === "resume" ? { resumeText, github: fields.github } : fields;
      const data = await post<{ profile: MasterProfile; masterResume: string; githubNote?: string }>("/api/profile", input);
      resetJobs();
      setDemo(false);
      setProfile(data.profile);
      setMasterResume(data.masterResume);
      setGithubNote(data.githubNote);
    } catch (e) {
      setError(e instanceof Error ? e.message : "构建档案失败");
    } finally {
      setBusy(false);
    }
  }

  /** Results of an earlier search must not stay attached to the new job ids. */
  function resetJobs() {
    setJobsResult(null);
    setSelected([]);
    setTailorMap({});
    setInterviewMap({});
    setTrace([]);
    setApproved(false);
    setApproveChecked(false);
  }

  async function runAgent(body: unknown) {
    const res = await fetch("/api/agent", { method: "POST", headers: headers(), body: JSON.stringify(body) });
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "请求失败");
    let finished = false;
    await readEvents<AgentEvent>(res.body, (event) => {
      if (event.type === "step") setTrace((steps) => [...steps, event.step]);
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "result") {
        finished = true;
        setJobsResult(event.result);
      }
    });
    if (!finished) throw new Error("连接中断，请重新搜索");
  }

  async function runDemo() {
    resetJobs();
    setDemo(true);
    setProfile(demoProfile);
    setMasterResume("（示例档案，没有简历）");
    setStep(1);
    setBusy(true);
    setError(null);
    try {
      await runAgent({ demo: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "演示运行失败");
    } finally {
      setBusy(false);
    }
  }

  async function searchJobs() {
    if (demo) return runDemo();
    resetJobs();
    setBusy(true);
    setError(null);
    try {
      if (mode === "agent") await runAgent({ profile });
      else setJobsResult(await post<JobsResult>("/api/jobs", { profile }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "搜岗失败");
    } finally {
      setBusy(false);
    }
  }

  function jobById(id: string) {
    return jobsResult?.jobs.find((j) => j.id === id);
  }

  async function genTailor(id: string) {
    const job = jobById(id);
    if (!job || !profile) return;
    setBusy(true);
    setError(null);
    try {
      const data = await post<TailorResult>("/api/tailor", { masterResume, profile, job, requirement });
      setTailorMap((m) => ({ ...m, [id]: data }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "定制失败");
    } finally {
      setBusy(false);
    }
  }

  async function genInterview(id: string) {
    const job = jobById(id);
    if (!job || !profile) return;
    setBusy(true);
    setError(null);
    try {
      const data = await post<InterviewPlan>("/api/interview", { profile, job });
      setInterviewMap((m) => ({ ...m, [id]: data }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "面试方案生成失败");
    } finally {
      setBusy(false);
    }
  }

  function goTailor() {
    if (selected.length === 0) return;
    setActiveJob(selected[0]);
    setStep(2);
  }

  const box = "rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2.5 text-sm";
  const primary = "rounded-lg bg-foreground text-background px-5 py-2 text-sm font-medium disabled:opacity-40";
  const ghost = "shrink-0 whitespace-nowrap rounded-lg border border-black/15 dark:border-white/20 px-4 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40";

  return (
    <main className="max-w-3xl mx-auto px-5 py-8 font-sans">
      <header className="mb-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">job-pilot · 求职助手</h1>
          <button onClick={() => { const n: OutLang = outLang === "zh" ? "en" : "zh"; setOutLang(n); persist({ outLang: n }); }} className="text-xs px-3 py-1.5 rounded border border-black/15 dark:border-white/20">
            生成语言：{outLang === "zh" ? "中文" : "English"}
          </button>
        </div>
        <p className="text-black/60 dark:text-white/60 text-sm mt-1">
          档案 → 联网搜岗 → 选岗 → 按 JD 定制简历 → 面试准备 → 经你授权后才投递。不虚构、不自动投递。
        </p>
      </header>

      {/* settings */}
      <details className="mb-5 rounded-xl border border-black/10 dark:border-white/15 p-4">
        <summary className="cursor-pointer text-sm font-medium">
          ⚙️ 模型与搜索设置 <span className="text-black/50 dark:text-white/50 font-normal">— {providerMeta.label} · {searchProvider}{savedCfg ? " · 已保存 Key" : " · 未配置"}</span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <div className="text-xs text-black/50 dark:text-white/50 mb-1">模型提供方</div>
            <div className="flex flex-wrap gap-2">
              {PROVIDERS.map((p) => (
                <button key={p.id} onClick={() => setProvider(p.id)} className={`text-xs px-3 py-1.5 rounded-full border ${provider === p.id ? "bg-foreground text-background border-transparent" : "border-black/15 dark:border-white/20"}`}>{p.label}</button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <input type={showKeys ? "text" : "password"} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider === "anthropic" ? "sk-ant-..." : "模型 API Key"} className={`flex-1 ${box} font-mono`} autoComplete="off" />
            <button onClick={() => setShowKeys((s) => !s)} className={ghost}>{showKeys ? "隐藏" : "显示"}</button>
          </div>
          <div className={`grid gap-2 ${providerMeta.needsBaseURL ? "sm:grid-cols-2" : ""}`}>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={`模型（默认 ${providerMeta.hint}）`} className={`${box} font-mono`} />
            {providerMeta.needsBaseURL && <input value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="Base URL（如 https://api.openai.com/v1）" className={`${box} font-mono`} />}
          </div>
          <div>
            <div className="text-xs text-black/50 dark:text-white/50 mb-1">联网搜索（岗位）</div>
            <div className="flex gap-2">
              <select value={searchProvider} onChange={(e) => setSearchProvider(e.target.value as SearchProvider)} className={box}>
                <option value="tavily">Tavily</option>
                <option value="serper">Serper</option>
              </select>
              <input type={showKeys ? "text" : "password"} value={searchKey} onChange={(e) => setSearchKey(e.target.value)} placeholder="搜索 API Key" className={`flex-1 ${box} font-mono`} autoComplete="off" />
            </div>
          </div>
          <div>
            <div className="text-xs text-black/50 dark:text-white/50 mb-1">GitHub Token（可选，提高仓库拉取额度 60→5000/时）</div>
            <input type={showKeys ? "text" : "password"} value={githubToken} onChange={(e) => setGithubToken(e.target.value)} placeholder="ghp_...（留空也能用，只是额度低）" className={`w-full ${box} font-mono`} autoComplete="off" />
          </div>
          <div className="flex gap-2">
            <button onClick={() => persist()} disabled={!apiKey.trim()} className={primary}>保存到本浏览器</button>
            {savedCfg && <button onClick={() => { localStorage.removeItem(CFG_STORAGE); setApiKey(""); setSearchKey(""); setSavedCfg(false); }} className={ghost}>清除</button>}
          </div>
          <p className="text-xs text-black/50 dark:text-white/50">Key 仅存于本浏览器，随请求发送、当次使用，不保存到服务端。</p>
        </div>
      </details>

      {/* stepper */}
      <div className="flex flex-wrap items-center gap-1 mb-6 text-xs whitespace-nowrap">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-1">
            <span className={`px-2.5 py-1 rounded-full ${i === step ? "bg-foreground text-background" : i < step ? "text-green-600" : "text-black/40 dark:text-white/40"}`}>{i + 1}. {s}</span>
            {i < STEPS.length - 1 && <span className="text-black/25 dark:text-white/25">→</span>}
          </div>
        ))}
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}

      {/* STEP 1: PROFILE */}
      {step === 0 && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-semibold">① 提供你的资料</h2>
            <p className="text-sm text-black/60 dark:text-white/60">直接拖入简历（PDF / DOCX / 图片 / 文本），或没有简历时填写学校、专业、GitHub、项目等，我来构建一份不篡改事实的「母版档案」。</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setTab("resume")} className={tab === "resume" ? primary : ghost}>已有简历</button>
            <button onClick={() => setTab("fields")} className={tab === "fields" ? primary : ghost}>从零构建</button>
          </div>

          {tab === "resume" ? (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium">简历原件</span>
                <label className="text-xs underline cursor-pointer text-black/60 dark:text-white/60">
                  {parsing ? "解析中…" : "上传 PDF / DOCX / 图片 / TXT"}
                  <input type="file" accept={`${ACCEPTED_FILES},image/*`} className="hidden" onChange={(e) => handleFiles(e.target.files)} />
                </label>
              </div>
              <div className="relative" onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}>
                <textarea value={resumeText} onChange={(e) => setResumeText(e.target.value)} placeholder="粘贴简历文本，或把文件拖到这里…" rows={12} className={`w-full ${box} font-mono resize-y`} />
                {dragOver && <div className="absolute inset-0 rounded-lg border-2 border-dashed border-foreground/60 bg-background/80 flex items-center justify-center text-sm font-medium pointer-events-none">松开以解析文件</div>}
              </div>
              <input value={fields.github} onChange={(e) => setFields({ ...fields, github: e.target.value })} placeholder="GitHub 链接（可选）—— 会真实拉取仓库，分析项目与代码实力" className={box} />
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={fields.github} onChange={(e) => setFields({ ...fields, github: e.target.value })} placeholder="GitHub / 作品集链接" className={box} />
              <input value={fields.school} onChange={(e) => setFields({ ...fields, school: e.target.value })} placeholder="学校" className={box} />
              <input value={fields.major} onChange={(e) => setFields({ ...fields, major: e.target.value })} placeholder="专业 / 学历" className={box} />
              <input value={fields.gradTime} onChange={(e) => setFields({ ...fields, gradTime: e.target.value })} placeholder="毕业时间（如 2026.06）" className={box} />
              <input value={fields.skills} onChange={(e) => setFields({ ...fields, skills: e.target.value })} placeholder="技能（语言/框架/工具）" className={`${box} sm:col-span-2`} />
              <textarea value={fields.projects} onChange={(e) => setFields({ ...fields, projects: e.target.value })} placeholder="项目经历" rows={3} className={`${box} sm:col-span-2`} />
              <textarea value={fields.internships} onChange={(e) => setFields({ ...fields, internships: e.target.value })} placeholder="实习 / 科研经历" rows={2} className={`${box} sm:col-span-2`} />
              <input value={fields.targets} onChange={(e) => setFields({ ...fields, targets: e.target.value })} placeholder="目标岗位 / 行业 / 城市" className={`${box} sm:col-span-2`} />
            </div>
          )}

          <div className="flex gap-2 items-center">
            <button onClick={buildProfile} disabled={busy || (tab === "resume" ? resumeText.trim().length < 30 : !fields.github && !fields.school && !fields.skills)} className={primary}>{busy ? "构建中…" : "构建母版档案"}</button>
            <button onClick={runDemo} disabled={busy} className={ghost}>看演示（无需 Key）</button>
            <span className="text-xs text-black/50 dark:text-white/50">使用 {providerMeta.label}</span>
          </div>

          {githubNote && <p className="text-xs text-amber-600">⚠️ {githubNote}</p>}

          {profile && !demo && (
            <div className="flex flex-col gap-3 mt-2">
              <div className="rounded-xl border border-black/10 dark:border-white/15 p-4 flex flex-col gap-3">
                <h3 className="font-semibold text-sm">母版档案</h3>
                <div className="grid gap-3 sm:grid-cols-2 text-sm">
                  <div><div className="text-xs text-black/50 mb-1">技能</div><Chips items={profile.skills} /></div>
                  <div><div className="text-xs text-black/50 mb-1">目标地点</div><Chips items={profile.targetLocations} /></div>
                  <div><div className="text-xs text-green-600 mb-1">优势</div><ul className="list-disc pl-5 space-y-0.5">{profile.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
                  <div><div className="text-xs text-red-600 mb-1">短板</div><ul className="list-disc pl-5 space-y-0.5">{profile.weaknesses.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
                  <div><div className="text-xs text-emerald-600 mb-1">建议方向</div><Chips items={profile.recommendDirections} /></div>
                  <div><div className="text-xs text-black/50 mb-1">不建议</div><Chips items={profile.avoidDirections} /></div>
                </div>
                {profile.projectEvidence.length > 0 && (
                  <div>
                    <div className="text-xs text-black/50 mb-1">项目证据</div>
                    <ul className="space-y-1 text-sm">
                      {profile.projectEvidence.map((p, i) => (
                        <li key={i}><b>{p.name}</b> — {p.role}. {p.evidence} {p.gaps && <span className="text-black/50">（缺口：{p.gaps}）</span>}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <details className="rounded-xl border border-black/10 dark:border-white/15 p-4">
                <summary className="cursor-pointer text-sm font-medium">母版简历（Markdown）</summary>
                <pre className="whitespace-pre-wrap text-sm mt-2">{masterResume}</pre>
              </details>
              <button onClick={() => setStep(1)} className={`${primary} self-start`}>下一步：联网搜岗 →</button>
            </div>
          )}
        </section>
      )}

      {/* STEP 2: JOBS */}
      {step === 1 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold">② 联网搜岗 & 选择</h2>
              <p className="text-sm text-black/60 dark:text-white/60">按档案联网搜索真实岗位并打分。勾选你感兴趣的，或参考 AI 推荐（稳妥 / 冲刺）。</p>
            </div>
            <button onClick={() => setStep(0)} className={ghost}>← 返回</button>
          </div>
          {demo ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">演示模式：岗位和公司都是虚构的，决策是预设脚本，没有调用模型。循环控制和链接校验是真实代码。</p>
          ) : (
            <fieldset className="flex flex-col gap-1 text-sm" disabled={busy}>
              <legend className="text-xs text-black/50 dark:text-white/50 mb-1">搜索方式</legend>
              <label className="flex items-center gap-2"><input type="radio" name="mode" checked={mode === "agent"} onChange={() => setMode("agent")} />Agent：边搜边调整，会打开岗位原文，最多 8 步</label>
              <label className="flex items-center gap-2"><input type="radio" name="mode" checked={mode === "fixed"} onChange={() => setMode("fixed")} />固定流程：一次搜完再打分，通常更快、更省</label>
            </fieldset>
          )}
          <button onClick={searchJobs} disabled={busy} className={`${primary} self-start`}>{busy ? "搜索中…" : demo ? "重新播放演示" : jobsResult ? "重新搜索" : "开始联网搜岗"}</button>

          {(trace.length > 0 || (busy && (demo || mode === "agent"))) && <AgentTrace steps={trace} running={busy} tokens={jobsResult?.tokens} />}

          {jobsResult && (
            <>
              <p className="text-xs text-black/50 dark:text-white/50">{jobsResult.note}</p>
              {jobsResult.recommendation.why && (
                <div className="rounded-xl border border-black/10 dark:border-white/15 p-4 text-sm">
                  <div className="font-medium mb-1">AI 推荐</div>
                  <p className="text-black/70 dark:text-white/70 mb-2">{jobsResult.recommendation.why}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div><span className="text-xs text-green-600">稳妥投递：</span>{jobsResult.recommendation.safe.map((id) => jobById(id)?.company).filter(Boolean).join("、") || "—"}</div>
                    <div><span className="text-xs text-amber-600">冲刺投递：</span>{jobsResult.recommendation.reach.map((id) => jobById(id)?.company).filter(Boolean).join("、") || "—"}</div>
                  </div>
                </div>
              )}
              {jobsResult.jobs.length === 0 && <p className="text-sm text-black/50">未找到合适岗位，换个方向或补充档案。</p>}
              <div className="flex flex-col gap-2">
                {jobsResult.jobs.map((j) => {
                  const on = selected.includes(j.id);
                  return (
                    <label key={j.id} className={`rounded-xl border p-3 flex gap-3 cursor-pointer ${on ? "border-foreground" : "border-black/10 dark:border-white/15"}`}>
                      <input type="checkbox" checked={on} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, j.id] : s.filter((x) => x !== j.id)))} className="mt-1" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-medium">{j.title}</span>
                          <span className="text-sm text-black/60 dark:text-white/60">· {j.company} · {j.location}</span>
                          <span className={`text-sm font-bold ${scoreColor(j.score)}`}>{j.score}</span>
                          <span className={`text-xs ${levelColor(j.level)}`}>{LEVEL_LABEL[j.level] ?? j.level}</span>
                        </div>
                        <div className="text-xs text-black/50 dark:text-white/50 mt-0.5">{[j.employmentType, j.recruitType, j.gradYear, j.stillOpen === "yes" ? "可投" : j.stillOpen === "no" ? "已关闭" : "待核验", j.source].filter(Boolean).join(" · ")}</div>
                        <p className="text-sm mt-1"><b>理由：</b>{j.reasons}</p>
                        {j.gaps && <p className="text-sm text-black/60 dark:text-white/60"><b>缺口：</b>{j.gaps}</p>}
                        <div className="flex gap-3 mt-1 text-xs">
                          {j.officialUrl && <a href={j.officialUrl} target="_blank" rel="noreferrer" className="underline text-blue-600">官网 ↗</a>}
                          {j.platformUrl && <a href={j.platformUrl} target="_blank" rel="noreferrer" className="underline text-black/50">平台 ↗</a>}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
              {demo && <p className="text-sm text-black/60 dark:text-white/60">演示到此为止。返回第 1 步填写你的资料和 Key，就能继续定制简历和准备面试。</p>}
              {!demo && selected.length > 0 && <button onClick={goTailor} className={`${primary} self-start`}>下一步：定制简历（已选 {selected.length}）→</button>}
            </>
          )}
        </section>
      )}

      {/* STEP 3: TAILOR */}
      {step === 2 && (
        <StepPerJob
          title="③ 按 JD 定制简历"
          subtitle="每个岗位独立生成定制简历，仅调整表达与重点，不虚构。"
          selected={selected}
          jobById={jobById}
          activeJob={activeJob}
          setActiveJob={setActiveJob}
          onBack={() => setStep(1)}
          onNext={() => { setActiveJob(selected[0]); setStep(3); }}
          nextLabel="下一步：面试准备 →"
          ghost={ghost}
          primary={primary}
          box={box}
        >
          <div className="flex flex-col gap-2">
            <input value={requirement} onChange={(e) => setRequirement(e.target.value)} placeholder="你的需求（可选）：如“突出领导力/精简一页/强调云技能”" className={box} />
            <button onClick={() => genTailor(activeJob)} disabled={busy} className={`${primary} self-start`}>{busy ? "生成中…" : tailorMap[activeJob] ? "重新生成" : "生成定制简历"}</button>
            {tailorMap[activeJob] && <TailorView t={tailorMap[activeJob]} />}
          </div>
        </StepPerJob>
      )}

      {/* STEP 4: INTERVIEW */}
      {step === 3 && (
        <StepPerJob
          title="④ 面试准备"
          subtitle="基于你的真实经历，针对该岗位生成自我介绍、追问、技术/HR 问题与学习计划。"
          selected={selected}
          jobById={jobById}
          activeJob={activeJob}
          setActiveJob={setActiveJob}
          onBack={() => setStep(2)}
          onNext={() => setStep(4)}
          nextLabel="下一步：投递授权 →"
          ghost={ghost}
          primary={primary}
          box={box}
        >
          <div className="flex flex-col gap-2">
            <button onClick={() => genInterview(activeJob)} disabled={busy} className={`${primary} self-start`}>{busy ? "生成中…" : interviewMap[activeJob] ? "重新生成" : "生成面试方案"}</button>
            {interviewMap[activeJob] && <InterviewView p={interviewMap[activeJob]} />}
          </div>
        </StepPerJob>
      )}

      {/* STEP 5: APPROVE */}
      {step === 4 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">⑤ 投递授权</h2>
            <button onClick={() => setStep(3)} className={ghost}>← 返回</button>
          </div>
          <p className="text-sm text-black/60 dark:text-white/60">以下是你选择并准备好的岗位。<b>本工具不会自动投递、不会发邮件、不会填表</b>——授权只表示你确认这些内容可用于你手动投递。</p>
          <ul className="flex flex-col gap-2">
            {selected.map((id) => {
              const j = jobById(id);
              const t = tailorMap[id];
              return (
                <li key={id} className="rounded-xl border border-black/10 dark:border-white/15 p-3 text-sm">
                  <div className="font-medium">{j?.title} · {j?.company}</div>
                  <div className="text-xs text-black/50 dark:text-white/50">建议文件名：{t?.suggestedFilename ?? "（未生成定制简历）"}</div>
                  {j?.officialUrl && <a href={j.officialUrl} target="_blank" rel="noreferrer" className="text-xs underline text-blue-600">投递入口（官网）↗</a>}
                </li>
              );
            })}
          </ul>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={approveChecked} onChange={(e) => setApproveChecked(e.target.checked)} />
            我确认授权：可将以上定制简历用于我<b>手动</b>投递。
          </label>
          <button onClick={() => setApproved(true)} disabled={!approveChecked} className={`${primary} self-start`}>确认授权</button>
          {approved && (
            <div className="rounded-xl border border-green-500/40 bg-green-500/10 p-4 text-sm">
              <p className="font-medium text-green-700 dark:text-green-400">已授权。下一步由你手动完成：</p>
              <ol className="list-decimal pl-5 mt-1 space-y-1">
                <li>用建议文件名导出各岗位定制简历</li>
                <li>点击各岗位「官网投递入口」提交</li>
                <li>按面试方案准备</li>
              </ol>
              <p className="mt-2 text-black/60 dark:text-white/60">（自动投递涉及各平台规约与账号风险，故始终交由你本人操作。）</p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function StepPerJob(props: {
  title: string;
  subtitle: string;
  selected: string[];
  jobById: (id: string) => ScoredJob | undefined;
  activeJob: string;
  setActiveJob: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
  ghost: string;
  primary: string;
  box: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold">{props.title}</h2>
          <p className="text-sm text-black/60 dark:text-white/60">{props.subtitle}</p>
        </div>
        <button onClick={props.onBack} className={props.ghost}>← 返回</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {props.selected.map((id) => {
          const j = props.jobById(id);
          return (
            <button key={id} onClick={() => props.setActiveJob(id)} className={`text-xs px-3 py-1.5 rounded-full border ${props.activeJob === id ? "bg-foreground text-background border-transparent" : "border-black/15 dark:border-white/20"}`}>
              {j?.company} · {j?.title}
            </button>
          );
        })}
      </div>
      {props.children}
      <button onClick={props.onNext} className={`${props.primary} self-start`}>{props.nextLabel}</button>
    </section>
  );
}

function TailorView({ t }: { t: TailorResult }) {
  return (
    <div className="flex flex-col gap-3 mt-1">
      <div className="rounded-xl border border-black/10 dark:border-white/15 p-4">
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-sm font-medium">定制简历</h3>
          <button onClick={() => navigator.clipboard.writeText(t.tailoredResume)} className="text-xs px-2 py-1 rounded border border-black/15 dark:border-white/20">复制</button>
        </div>
        <pre className="whitespace-pre-wrap text-sm">{t.tailoredResume}</pre>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <div><div className="text-xs text-black/50 mb-1">相对母版的修改</div><ul className="list-disc pl-5 space-y-0.5">{t.changeList.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
        <div>
          <div className="text-xs text-black/50 mb-1">JD 关键词覆盖</div>
          <div className="mb-1"><span className="text-green-600 text-xs">已覆盖：</span><Chips items={t.keywordCoverage.covered} /></div>
          <div><span className="text-red-600 text-xs">缺失：</span><Chips items={t.keywordCoverage.missing} /></div>
        </div>
        <div><div className="text-xs text-red-600 mb-1">仍存在的缺口</div><ul className="list-disc pl-5 space-y-0.5">{t.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>
        <div><div className="text-xs text-black/50 mb-1">建议文件名</div><code className="text-xs">{t.suggestedFilename}</code></div>
      </div>
      <div className="rounded-xl border border-black/10 dark:border-white/15 p-4 text-sm">
        <div className="text-xs text-black/50 mb-1">项目补强建议</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div><b className="text-xs">投递前必做</b><ul className="list-disc pl-5">{t.projectBoost.beforeApply.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div><b className="text-xs">面试前完成</b><ul className="list-disc pl-5">{t.projectBoost.beforeInterview.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div><b className="text-xs">面试中说明在学</b><ul className="list-disc pl-5">{t.projectBoost.mentionInInterview.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div><b className="text-xs">不建议临时补</b><ul className="list-disc pl-5">{t.projectBoost.notWorth.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        </div>
      </div>
    </div>
  );
}

function InterviewView({ p }: { p: InterviewPlan }) {
  return (
    <div className="flex flex-col gap-3 mt-1 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-black/10 dark:border-white/15 p-3"><div className="text-xs text-black/50 mb-1">60 秒自我介绍（中文）</div><p className="whitespace-pre-wrap">{p.selfIntroCN}</p></div>
        <div className="rounded-xl border border-black/10 dark:border-white/15 p-3"><div className="text-xs text-black/50 mb-1">60s Self-intro (EN)</div><p className="whitespace-pre-wrap">{p.selfIntroEN}</p></div>
      </div>
      <div className="rounded-xl border border-black/10 dark:border-white/15 p-3">
        <div className="text-xs text-black/50 mb-1">最可能被深挖的项目 & 追问</div>
        {p.topProjects.map((tp, i) => (
          <div key={i} className="mb-2"><b>{tp.project}</b><ul className="list-disc pl-5">{tp.followups.map((f, j) => <li key={j}>{f}</li>)}</ul></div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><div className="text-xs text-black/50 mb-1">技术面问题</div><ul className="list-disc pl-5 space-y-0.5">{p.techQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>
        <div><div className="text-xs text-black/50 mb-1">HR 面问题</div><ul className="list-disc pl-5 space-y-0.5">{p.hrQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>
      </div>
      <div className="rounded-xl border border-black/10 dark:border-white/15 p-3"><div className="text-xs text-black/50 mb-1">为什么选这家公司/岗位</div><p className="whitespace-pre-wrap">{p.whyCompany}</p></div>
      <div><div className="text-xs text-black/50 mb-1">短板的诚实回答</div>{p.weaknessAnswers.map((w, i) => <p key={i}><b>{w.weakness}：</b>{w.answer}</p>)}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><div className="text-xs text-black/50 mb-1">学习计划</div><ul className="list-disc pl-5 space-y-0.5">{p.learningPlan.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div><div className="text-xs text-black/50 mb-1">可反问面试官</div><ul className="list-disc pl-5 space-y-0.5">{p.questionsToAsk.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      </div>
    </div>
  );
}
