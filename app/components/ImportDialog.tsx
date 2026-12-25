import { useState } from "react";
import { BOOKMARKLET } from "../../lib/importJob";
import { Dialog } from "./Dialog";

export function ImportDialog({ busy, error, onImport, onClose }: { busy: boolean; error: string; onImport: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <Dialog title="导入岗位" onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onImport(text); }}>
        <label className="flex flex-col gap-1 text-sm">岗位链接，或岗位文字
          <textarea className="field min-h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder="牛客、公司官网可以贴链接；BOSS直聘、猎聘请粘贴文字" />
        </label>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <button className="btn btn-main self-start" disabled={busy || !text.trim()}>{busy ? "正在读取…" : "导入"}</button>
      </form>
      <section className="mt-6 border-t border-line pt-4 text-sm">
        <h3 className="mb-1 font-medium">在电脑上一键复制岗位</h3>
        <p className="mb-3 text-muted">把下面的按钮拖到书签栏。打开 BOSS直聘或猎聘的岗位页后点一下，再回来粘贴。它只复制你正在看的这一页。</p>
        {/* React refuses javascript: links in JSX, so set it on the element. */}
        <a ref={(el) => el?.setAttribute("href", BOOKMARKLET)} onClick={(e) => e.preventDefault()} className="btn" draggable>复制岗位</a>
      </section>
    </Dialog>
  );
}
