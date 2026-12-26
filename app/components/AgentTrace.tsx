import type { AgentStep, TokenUsage } from "../../lib/agentLoop";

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
    <details open={running} className="border-b border-line px-4 py-3">
      <summary className="text-sm">
        <span className="mr-3 font-semibold">Agent 步骤记录</span>
        <span className="text-muted tabular-nums">
          {steps.length} 步 · {seconds.toFixed(1)} 秒{totalTokens > 0 && ` · ${totalTokens.toLocaleString()} tokens`}
        </span>
      </summary>
      <ol className="mt-3 flex flex-col gap-3" aria-live="polite">
        {steps.map((step) => (
          <li key={step.n} className="text-sm grid grid-cols-[4rem_1fr] gap-2">
            <span className={step.ok ? "font-medium" : "font-medium text-bad"}>
              {step.n}. {LABEL[step.action] ?? step.action}
            </span>
            <div className="min-w-0 break-words">
              <p>{step.reason}{step.forced && <span className="text-warn">（程序强制）</span>}</p>
              {step.input && <p className="font-mono text-xs text-muted">{step.input}</p>}
              <p className={`text-xs ${step.ok ? "text-muted" : "text-bad"}`}>{step.observation}</p>
            </div>
          </li>
        ))}
      </ol>
      {running && <p className="text-sm text-muted mt-3">正在决定下一步…</p>}
    </details>
  );
}
