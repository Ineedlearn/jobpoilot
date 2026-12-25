/**
 * Read one public web page as plain text for the agent's fetch_page tool.
 * The URL comes (indirectly) from the open web, so private hosts are refused
 * and every redirect is re-checked before it is followed.
 */

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;
const MAX_CHARS = 5_000;

export function assertPublicUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Not a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) pages can be read.");
  if (url.username || url.password) throw new Error("URLs with credentials are refused.");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  // new URL() already rewrites forms such as 0x7f.1 or 2130706433 to dotted IPv4.
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
  const isInternal = !host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host);
  if (isIp || isInternal) throw new Error("Private or IP-address hosts are refused.");
  return url;
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

function stripTags(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(p|div|li|ul|ol|br|h[1-6]|tr|section|article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** schema.org JobPosting data survives on many pages that render with JavaScript. */
function jobPosting(html: string): string {
  const scripts = html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, raw] of scripts) {
    try {
      const data = JSON.parse(raw);
      const nodes = Array.isArray(data) ? data : (data["@graph"] ?? [data]);
      const job = nodes.find((node: Record<string, unknown>) => [node?.["@type"]].flat().includes("JobPosting"));
      if (!job) continue;
      return [
        `Title: ${job.title ?? ""}`,
        `Posted: ${job.datePosted ?? "unknown"} | Valid through: ${job.validThrough ?? "unknown"}`,
        // Descriptions are usually entity-encoded HTML.
        stripTags(decodeEntities(String(job.description ?? ""))),
      ].join("\n");
    } catch {
      // Malformed JSON-LD is common; fall back to the visible text.
    }
  }
  return "";
}

export function htmlToText(html: string, maxChars = MAX_CHARS): string {
  return (jobPosting(html) || stripTags(html)).slice(0, maxChars);
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}

export async function fetchPage(input: string, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = assertPublicUrl(input);

  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: combined,
      headers: { "User-Agent": "job-pilot/0.2", Accept: "text/html,text/plain" },
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      url = assertPublicUrl(new URL(location, url).href);
      continue;
    }
    if (!res.ok) throw new Error(`Page returned HTTP ${res.status}.`);
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/(html|plain)|application\/xhtml/i.test(type)) throw new Error(`Unsupported page type: ${type || "unknown"}.`);
    const text = htmlToText(await readCapped(res));
    if (text.length < 80) throw new Error("Page has almost no readable text (probably rendered with JavaScript).");
    return text;
  }
  throw new Error("Too many redirects.");
}
