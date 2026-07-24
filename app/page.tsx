"use client";

import { useState } from "react";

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

  async function analyze() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
