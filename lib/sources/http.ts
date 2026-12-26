const TIMEOUT_MS = 15_000;
const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; data: unknown }>();

/** GET JSON, remembered for ten minutes so repeated searches do not hammer employers' sites. */
export async function getJson<T>(url: string): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "job-pilot/0.3 (personal job search)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((error) => {
    throw new Error(error instanceof Error && error.name === "TimeoutError" ? "网站响应超时" : "连接不上网站");
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json().catch(() => {
    throw new Error("返回的不是 JSON，接口可能已改版");
  })) as T;
  if (cache.size > 50) cache.clear();
  cache.set(url, { at: Date.now(), data });
  return data;
}

export const clearCache = () => cache.clear();
