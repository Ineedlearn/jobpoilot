/**
 * Job search via the Adzuna public API — a legal, stable aggregator source.
 * Free keys at https://developer.adzuna.com/ (set ADZUNA_APP_ID / ADZUNA_APP_KEY).
 *
 * Note: Adzuna covers many countries (us, gb, au, ca, de, fr, in, sg, …) but
 * NOT mainland China. Descriptions are truncated snippets; the full posting is
 * at `url`.
 */

export interface JobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string; // snippet
  url: string;
  salary?: string;
}

interface AdzunaResult {
  id?: string | number;
  title?: string;
  description?: string;
  redirect_url?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  salary_min?: number;
  salary_max?: number;
}

export async function searchAdzuna(opts: {
  what: string;
  where?: string;
  country?: string;
  page?: number;
}): Promise<JobListing[]> {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) {
    throw new Error(
      "Adzuna API is not configured. Add ADZUNA_APP_ID and ADZUNA_APP_KEY to .env.local (free keys at https://developer.adzuna.com/).",
    );
  }

  const country = (opts.country || "us").toLowerCase();
  const page = opts.page ?? 1;
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: "10",
    what: opts.what,
    "content-type": "application/json",
  });
  if (opts.where?.trim()) params.set("where", opts.where.trim());

  const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Adzuna request failed (${res.status}). ${text.slice(0, 200)}`);
  }
  const data = (await res.json()) as { results?: AdzunaResult[] };

  return (data.results ?? []).map((r) => ({
    id: String(r.id ?? crypto.randomUUID()),
    title: r.title ?? "Untitled role",
    company: r.company?.display_name ?? "",
    location: r.location?.display_name ?? "",
    description: r.description ?? "",
    url: r.redirect_url ?? "",
    salary:
      typeof r.salary_min === "number"
        ? `${Math.round(r.salary_min)}–${Math.round(r.salary_max ?? r.salary_min)}`
        : undefined,
  }));
}
