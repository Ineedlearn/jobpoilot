import { useState } from "react";
import { DEFAULT_BOARDS, parseBoard } from "../../lib/sources";
import type { Config, Provider } from "./config";
import { Dialog } from "./Dialog";

const PROVIDERS: { id: Provider; label: string; model: string }[] = [
  { id: "anthropic", label: "Claude", model: "claude-opus-4-8" },
  { id: "deepseek", label: "DeepSeek", model: "deepseek-chat" },
  { id: "openai", label: "OpenAI 兼容接口（Kimi、通义等）", model: "gpt-4o-mini" },
];

export function SettingsDialog({ config, onSave, onClose }: { config: Config; onSave: (c: Config) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(config);
  const [board, setBoard] = useState("");
  const [boardError, setBoardError] = useState("");
  const set = (patch: Partial<Config>) => setDraft((d) => ({ ...d, ...patch }));
  const provider = PROVIDERS.find((p) => p.id === draft.provider) ?? PROVIDERS[0];

  function addBoard() {
    const parsed = parseBoard(board);
    if (!parsed) return setBoardError("只支持 greenhouse.io、lever.co 或 ashbyhq.com 上的招聘页链接。");
    if ([...DEFAULT_BOARDS, ...draft.boards].some((b) => b.kind === parsed.kind && b.slug === parsed.slug)) return setBoardError("已经添加过了。");
    set({ boards: [...draft.boards, parsed] });
    setBoard("");
    setBoardError("");
  }

  return (
    <Dialog title="设置" onClose={onClose}>
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); onSave({ ...draft, apiKey: draft.apiKey.trim(), model: draft.model.trim(), baseURL: draft.baseURL.trim(), searchKey: draft.searchKey.trim() }); }}>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-medium">AI 模型</legend>
          <p className="text-sm text-muted">匹配分析、改简历、面试准备和 Agent 搜索需要 Key。搜官网和筛选不需要。</p>
          <label className="flex flex-col gap-1 text-sm">模型
            <select className="field" value={draft.provider} onChange={(e) => set({ provider: e.target.value as Provider })}>
              {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">API Key
            <input className="field font-mono" type="password" autoComplete="off" value={draft.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
          </label>
          {draft.provider === "openai" && (
            <label className="flex flex-col gap-1 text-sm">接口地址
              <input className="field font-mono" value={draft.baseURL} onChange={(e) => set({ baseURL: e.target.value })} placeholder="https://api.openai.com/v1" />
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm">模型名称（可选）
            <input className="field font-mono" value={draft.model} onChange={(e) => set({ model: e.target.value })} placeholder={provider.model} />
          </label>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-medium">全网搜索（可选）</legend>
          <p className="text-sm text-muted">填了以后，Agent 除了公司官网，还会搜公开网页上的招聘公告。</p>
          <div className="flex gap-2">
            <select aria-label="搜索服务" className="field w-auto" value={draft.searchProvider} onChange={(e) => set({ searchProvider: e.target.value as Config["searchProvider"] })}>
              <option value="tavily">Tavily</option>
              <option value="serper">Serper</option>
            </select>
            <input aria-label="搜索 Key" className="field font-mono" type="password" autoComplete="off" value={draft.searchKey} onChange={(e) => set({ searchKey: e.target.value })} placeholder="搜索 Key" />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-medium">公司官网</legend>
          <p className="text-sm text-muted">已内置：腾讯、{DEFAULT_BOARDS.map((b) => b.name).join("、")}。</p>
          {draft.boards.length > 0 && (
            <ul className="text-sm">
              {draft.boards.map((b) => (
                <li key={`${b.kind}:${b.slug}`} className="flex items-center justify-between gap-2 border-b border-line py-1">
                  <span>{b.name} <span className="text-muted">{b.kind}</span></span>
                  <button type="button" className="btn" onClick={() => set({ boards: draft.boards.filter((x) => x !== b) })}>移除</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input aria-label="招聘页链接" className="field" value={board} onChange={(e) => setBoard(e.target.value)} placeholder="https://jobs.lever.co/公司名" />
            <button type="button" className="btn" onClick={addBoard} disabled={!board.trim()}>添加</button>
          </div>
          {boardError && <p role="alert" className="text-sm text-bad">{boardError}</p>}
        </fieldset>

        <p className="text-sm text-muted">Key 保存在这个浏览器里，只在你发起请求时使用。别在公用电脑上保存。</p>
        <button className="btn btn-main self-start">保存设置</button>
      </form>
    </Dialog>
  );
}
