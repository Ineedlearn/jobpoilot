"use client";

import { useEffect, useState } from "react";

const LLM_STORAGE = "job-pilot:llm-config";

type Provider = "anthropic" | "deepseek" | "openai";
const PROVIDERS: { id: Provider; label: string; modelHint: string; needsBaseURL?: boolean }[] = [
  { id: "anthropic", label: "Claude (Anthropic)", modelHint: "claude-opus-4-8" },
  { id: "deepseek", label: "DeepSeek", modelHint: "deepseek-chat" },
  { id: "openai", label: "OpenAI-compatible", modelHint: "gpt-4o-mini", needsBaseURL: true },
];

interface MatchResult {
  score: number;
  strengths: string[];
  gaps: string[];
  reasoning: string;
}
interface ParsedJob {
  title?: string;
  company?: string;
  location?: string;
  mustHave: string[];
  niceToHave: string[];
  keywords: string[];
  summary: string;
}
interface InterviewPrep {
  interview: { q: string; a: string }[];
  coding: { q: string; hint: string }[];
}
interface AnalyzeResult {
  saved: boolean;
  parsedJob: ParsedJob;
  match: MatchResult;
  tailoredResume: string;
  coverLetter: string;
  interviewPrep: InterviewPrep;
}
interface JobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string;
  salary?: string;
}

function scoreColor(score: number): string {
  if (score >= 75) return "text-green-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-600";
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-black/10 dark:border-white/15 p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-black/60 dark:text-white/60 mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="text-xs px-2 py-1 rounded border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
    >
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}

export default function Home() {
  const [resume, setResume] = useState("");
  const [jd, setJd] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResult | null>(null);

  // "Bring your own provider/key/model": stored only in this browser's localStorage.
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savedKey, setSavedKey] = useState(false);

  const providerMeta = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LLM_STORAGE);
      if (raw) {
        const cfg = JSON.parse(raw) as { provider?: Provider; apiKey?: string; model?: string; baseURL?: string };
        if (cfg.provider) setProvider(cfg.provider);
        if (cfg.apiKey) setApiKey(cfg.apiKey);
        if (cfg.model) setModel(cfg.model);
        if (cfg.baseURL) setBaseURL(cfg.baseURL);
        if (cfg.apiKey) setSavedKey(true);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  function saveKey() {
    localStorage.setItem(
      LLM_STORAGE,
      JSON.stringify({ provider, apiKey: apiKey.trim(), model: model.trim(), baseURL: baseURL.trim() }),
    );
    setSavedKey(!!apiKey.trim());
  }

  function clearKey() {
    localStorage.removeItem(LLM_STORAGE);
    setApiKey("");
    setModel("");
    setBaseURL("");
    setSavedKey(false);
  }

  // Phase 2: job search (Adzuna).
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState("");
  const [country, setCountry] = useState("us");
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobListing[] | null>(null);

  function authHeaders(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    h["x-llm-provider"] = provider;
    if (apiKey.trim()) h["x-llm-api-key"] = apiKey.trim();
    if (model.trim()) h["x-llm-model"] = model.trim();
    if (baseURL.trim()) h["x-llm-base-url"] = baseURL.trim();
    return h;
  }

  async function searchJobs() {
    setSearching(true);
    setSearchErr(null);
    setJobs(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ what, where, country, resume }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setWhat(data.what ?? what);
      if (data.where) setWhere(data.where);
      setJobs(data.jobs as JobListing[]);
    } catch (e) {
      setSearchErr(e instanceof Error ? e.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  function useJob(job: JobListing) {
    const text = [
      `${job.title}${job.company ? ` — ${job.company}` : ""}`,
      job.location ? `Location: ${job.location}` : "",
      job.salary ? `Salary: ${job.salary}` : "",
      job.url ? `Source: ${job.url}` : "",
      "",
      job.description,
    ]
      .filter(Boolean)
      .join("\n");
    setJd(text);
    document.getElementById("jd-input")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function analyze() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ resume, jd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setResult(data as AnalyzeResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-3xl mx-auto px-5 py-10 font-sans">
      <header className="mb-8">
        <h1 className="text-3xl font-bold">job-pilot</h1>
        <p className="text-black/60 dark:text-white/60 mt-1">
          Paste your résumé and a job description. Get a fit score, a tailored résumé, a cover
          letter, and interview prep — powered by Claude.
        </p>
      </header>

      <details className="mb-6 rounded-xl border border-black/10 dark:border-white/15 p-4">
        <summary className="cursor-pointer text-sm font-medium">
          🤖 Model provider{" "}
          <span className="text-black/50 dark:text-white/50 font-normal">
            — {providerMeta.label}
            {savedKey ? " · using your own key" : " · optional (falls back to server key)"}
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                onClick={() => setProvider(p.id)}
                className={`text-xs px-3 py-1.5 rounded-full border ${
                  provider === p.id
                    ? "bg-foreground text-background border-transparent"
                    : "border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={provider === "anthropic" ? "sk-ant-..." : "API key"}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm font-mono"
            />
            <button
              onClick={() => setShowKey((s) => !s)}
              className="text-xs px-2 rounded border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
            >
              {showKey ? "Hide" : "Show"}
            </button>
          </div>

          <div className={`grid gap-2 ${providerMeta.needsBaseURL ? "sm:grid-cols-2" : ""}`}>
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={`Model (default ${providerMeta.modelHint})`}
              className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm font-mono"
            />
            {providerMeta.needsBaseURL && (
              <input
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                placeholder="Base URL (e.g. https://api.openai.com/v1)"
                className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm font-mono"
              />
            )}
          </div>

          <div className="flex gap-2">
            <button
              onClick={saveKey}
              className="text-xs px-3 py-1.5 rounded bg-foreground text-background disabled:opacity-40"
              disabled={!apiKey.trim()}
            >
              Save in this browser
            </button>
            {savedKey && (
              <button
                onClick={clearKey}
                className="text-xs px-3 py-1.5 rounded border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
              >
                Remove
              </button>
            )}
          </div>
          <p className="text-xs text-black/50 dark:text-white/50">
            Stored only in this browser (localStorage) and sent with each request for that call only —
            never saved on the server. DeepSeek &amp; OpenAI-compatible endpoints use the OpenAI chat
            format under the hood.
          </p>
        </div>
      </details>

      <details className="mb-6 rounded-xl border border-black/10 dark:border-white/15 p-4">
        <summary className="cursor-pointer text-sm font-medium">
          🔎 Find jobs{" "}
          <span className="text-black/50 dark:text-white/50 font-normal">
            — search Adzuna (optional). Leave keywords empty to derive them from your résumé.
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              value={what}
              onChange={(e) => setWhat(e.target.value)}
              placeholder="Keywords (e.g. frontend react)"
              className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm"
            />
            <input
              value={where}
              onChange={(e) => setWhere(e.target.value)}
              placeholder="Location (e.g. Berlin)"
              className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm"
            />
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-2 text-sm"
            >
              {["us", "gb", "au", "ca", "de", "fr", "nl", "in", "sg"].map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={searchJobs}
            disabled={searching || (!what.trim() && resume.trim().length < 30)}
            className="self-start rounded-lg bg-foreground text-background px-4 py-2 text-sm font-medium disabled:opacity-40"
          >
            {searching ? "Searching…" : what.trim() ? "Search" : "Suggest from résumé & search"}
          </button>
          <p className="text-xs text-black/50 dark:text-white/50">
            Adzuna covers many countries but not mainland China. Needs ADZUNA_APP_ID / ADZUNA_APP_KEY
            on the server.
          </p>

          {searchErr && (
            <p className="rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-600">
              {searchErr}
            </p>
          )}

          {jobs && jobs.length === 0 && (
            <p className="text-sm text-black/50 dark:text-white/50">No jobs found — try different keywords.</p>
          )}

          {jobs && jobs.length > 0 && (
            <ul className="flex flex-col gap-2 mt-1">
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className="rounded-lg border border-black/10 dark:border-white/15 p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{job.title}</p>
                    <p className="text-xs text-black/60 dark:text-white/60">
                      {[job.company, job.location, job.salary].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-xs text-black/50 dark:text-white/50 mt-1 line-clamp-2">
                      {job.description}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <button
                      onClick={() => useJob(job)}
                      className="text-xs px-2 py-1 rounded bg-foreground text-background whitespace-nowrap"
                    >
                      Use this JD →
                    </button>
                    {job.url && (
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs underline text-black/50 dark:text-white/50"
                      >
                        Open ↗
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium">Your résumé</label>
          <textarea
            value={resume}
            onChange={(e) => setResume(e.target.value)}
            placeholder="Paste your résumé text…"
            rows={12}
            className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-3 text-sm font-mono resize-y"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium">Job description</label>
          <textarea
            id="jd-input"
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder="Paste the JD (or the text from the job posting)…"
            rows={12}
            className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-3 text-sm font-mono resize-y"
          />
        </div>
      </div>

      <button
        onClick={analyze}
        disabled={loading || !resume.trim() || !jd.trim()}
        className="mt-4 w-full sm:w-auto rounded-lg bg-foreground text-background px-6 py-2.5 font-medium disabled:opacity-40"
      >
        {loading ? "Analyzing… (this runs several Claude calls)" : "Analyze & tailor"}
      </button>

      {error && (
        <p className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-8 flex flex-col gap-5">
          <Card title="Fit score">
            <div className="flex items-baseline gap-3">
              <span className={`text-5xl font-bold ${scoreColor(result.match.score)}`}>
                {result.match.score}
              </span>
              <span className="text-black/50 dark:text-white/50">/ 100</span>
              {!result.saved && (
                <span className="ml-auto text-xs text-black/40 dark:text-white/40">
                  (not saved — D1 not wired locally)
                </span>
              )}
            </div>
            <p className="mt-3 text-sm">{result.match.reasoning}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="text-xs font-semibold text-green-600 mb-1">Strengths</h3>
                <ul className="list-disc pl-5 text-sm space-y-1">
                  {result.match.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-red-600 mb-1">Gaps</h3>
                <ul className="list-disc pl-5 text-sm space-y-1">
                  {result.match.gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <Card title="Tailored résumé">
            <div className="flex justify-end mb-2">
              <CopyButton text={result.tailoredResume} />
            </div>
            <pre className="whitespace-pre-wrap text-sm font-sans">{result.tailoredResume}</pre>
          </Card>

          <Card title="Cover letter">
            <div className="flex justify-end mb-2">
              <CopyButton text={result.coverLetter} />
            </div>
            <pre className="whitespace-pre-wrap text-sm font-sans">{result.coverLetter}</pre>
          </Card>

          <Card title="Interview prep">
            <h3 className="text-xs font-semibold mb-2">High-frequency interview questions</h3>
            <ol className="space-y-3">
              {result.interviewPrep.interview.map((item, i) => (
                <li key={i}>
                  <p className="text-sm font-medium">Q{i + 1}. {item.q}</p>
                  <p className="text-sm text-black/70 dark:text-white/70 mt-1">{item.a}</p>
                </li>
              ))}
            </ol>
            <h3 className="text-xs font-semibold mt-5 mb-2">Coding / written-test questions</h3>
            <ol className="space-y-3">
              {result.interviewPrep.coding.map((item, i) => (
                <li key={i}>
                  <p className="text-sm font-medium">{i + 1}. {item.q}</p>
                  <p className="text-sm text-black/50 dark:text-white/50 mt-1">Hint: {item.hint}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}
    </main>
  );
}
