/**
 * Client-side résumé file → text extraction (browser only).
 * All heavy libs are dynamically imported inside the function so they never
 * load during SSR or on initial page load.
 *
 * Supported: .txt / .md (native), .pdf (pdfjs-dist), .docx (mammoth).
 */
export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) {
    return (await file.text()).trim();
  }

  if (name.endsWith(".docx")) {
    // Browser build has no bundled types.
    // @ts-expect-error no type declarations for the browser build
    const mammoth = await import("mammoth/mammoth.browser.js");
    const fn = mammoth.extractRawText ?? mammoth.default?.extractRawText;
    const arrayBuffer = await file.arrayBuffer();
    const { value } = await fn({ arrayBuffer });
    return String(value ?? "").trim();
  }

  if (name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    // @ts-expect-error Vite ?url import resolves to the worker asset URL
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text +=
        content.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
    }
    return text.trim();
  }

  throw new Error("Unsupported file type. Use PDF, DOCX, or TXT.");
}

export const ACCEPTED_FILES = ".pdf,.docx,.txt,.md";
