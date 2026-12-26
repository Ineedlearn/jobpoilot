import { useState } from "react";
import { ACCEPTED_FILES, extractText } from "../../lib/parseFile";
import { Dialog } from "./Dialog";

interface Props {
  resume: string;
  wishes: string;
  onSave: (resume: string, wishes: string) => void;
  onClose: () => void;
}

export function ResumeDialog({ resume, wishes, onSave, onClose }: Props) {
  const [text, setText] = useState(resume);
  const [want, setWant] = useState(wishes);
  const [status, setStatus] = useState("");
  const tooShort = text.trim().length > 0 && text.trim().length < 30;

  async function upload(file?: File) {
    if (!file) return;
    setStatus("正在读取…");
    try {
      const found = await extractText(file);
      if (found.length < 30) throw new Error("没有读到文字，可能是扫描件。请直接粘贴文字。");
      setText(found);
      setStatus("已读取，请检查文字是否完整。");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "读取失败，请直接粘贴文字。");
    }
  }

  return (
    <Dialog title="我的简历" onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onSave(text.trim(), want.trim()); }}>
        <label className="btn self-start focus-within:outline-2 focus-within:outline-accent">
          上传 PDF / Word / TXT
          <input type="file" accept={ACCEPTED_FILES} className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
        </label>
        <p role="status" className="text-sm text-muted empty:hidden">{status}</p>
        <label className="flex flex-col gap-1 text-sm">简历文字
          <textarea className="field min-h-64" value={text} onChange={(e) => setText(e.target.value)} placeholder="也可以直接粘贴" />
        </label>
        <label className="flex flex-col gap-1 text-sm">求职意向（可选）
          <input className="field" value={want} onChange={(e) => setWant(e.target.value)} placeholder="例如：上海或墨尔本，Agent 开发，2027 届校招" />
        </label>
        <p className="text-sm text-muted">简历保存在这个浏览器里。使用 AI 功能时，会经本应用的服务器发给你选择的模型。</p>
        {tooShort && <p className="text-sm text-bad">内容太短，请粘贴完整简历。</p>}
        <button className="btn btn-main self-start" disabled={text.trim().length < 30}>保存简历</button>
      </form>
    </Dialog>
  );
}
