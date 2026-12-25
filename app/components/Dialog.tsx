import { useEffect, useRef, type ReactNode } from "react";

/** Native modal dialog: focus trap, Escape and background inertness come for free. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className="m-auto max-h-[90dvh] w-[min(40rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-line bg-paper p-5 text-ink backdrop:bg-black/40">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button className="btn" onClick={() => ref.current?.close()}>关闭</button>
      </div>
      {children}
    </dialog>
  );
}
