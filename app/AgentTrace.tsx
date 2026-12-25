import type { AgentStep, TokenUsage } from "../lib/agentLoop";

const LABEL: Record<string, string> = {
  search_jobs: "搜索",
  fetch_page: "读原文",
  score_jobs: "打分",
  finish: "结束",
};

export function AgentTrace({ steps, running, tokens }: { steps: AgentStep[]; running: boolean; tokens?: TokenUsage }) {
  const seconds = steps.reduce((sum, step) => sum + step.ms, 0) / 1000;
  const totalTokens = tokens ? tokens.input + tokens.output : 0;
  return (
    <section aria-label="Agent 步骤记录" className="rounded-xl border border-black/10 dark:border-white/15 p-4">
      <div className="flex justify-between gap-3 text-sm mb-2">
        <h3 className="font-medium">Agent 步骤记录</h3>
        <span className="text-black/60 dark:text-white/60 tabular-nums">
          {steps.length} 步 · {seconds.toFixed(1)} 秒{totalTokens > 0 && ` · ${totalTokens.toLocaleString()} tokens`}
        </span>
      </div>
      <ol className="flex flex-col gap-3" aria-live="polite">
        {steps.map((step) => (
          <li key={step.n} className="text-sm grid grid-cols-[4rem_1fr] gap-2">
            <span className={step.ok ? "font-medium" : "font-medium text-red-600"}>
              {step.n}. {LABEL[step.action] ?? step.action}
            </span>
            <div className="min-w-0 break-words">
              <p>{step.reason}{step.forced && <span className="text-amber-600">（程序强制）</span>}</p>
              {step.input && <p className="font-mono text-xs text-black/60 dark:text-white/60">{step.input}</p>}
              <p className={`text-xs ${step.ok ? "text-black/60 dark:text-white/60" : "text-red-600"}`}>{step.observation}</p>
            </div>
          </li>
        ))}
      </ol>
      {running && <p className="text-sm text-black/60 dark:text-white/60 mt-3">正在决定下一步…</p>}
    </section>
  );
}
