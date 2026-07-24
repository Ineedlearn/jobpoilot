/**
 * Fetch real evidence from a candidate's public GitHub so the model reasons
 * from actual code, not the repo name. Optional token (BYOK) raises the rate
 * limit from 60/h to 5000/h.
 *
 * Per spec: analyze languages, structure, tests, deploy/demo, commit activity,
 * completeness — never infer project content from the repo name alone.
 */

export interface RepoEvidence {
  name: string;
  description: string;
  url: string;
  homepage: string; // deploy / demo if any
  primaryLanguage: string;
  languages: string[]; // by bytes desc
  stars: number;
  topics: string[];
  pushedAt: string;
  commitCount: number; // approximate (0 = unknown)
  hasTests: boolean;
  hasCI: boolean;
  readmeSnippet: string;
  topLevelFiles: string[];
}

export interface GithubEvidence {
  username: string;
  name: string;
  bio: string;
  publicRepos: number;
  repos: RepoEvidence[];
}

export function parseGithubUser(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/github\.com\/([^/\s?#]+)/i);
  const user = m ? m[1] : s.replace(/^@/, "");
  if (!/^[A-Za-z0-9-]{1,39}$/.test(user)) return null;
  return user;
}

function ghHeaders(token?: string, raw = false): Record<string, string> {
  const h: Record<string, string> = {
    "User-Agent": "job-pilot",
    Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token?.trim()) h.Authorization = `Bearer ${token.trim()}`;
  return h;
}

async function ghJson<T>(url: string, token?: string): Promise<T> {
  const res = await fetch(url, { headers: ghHeaders(token) });
  if (res.status === 403 || res.status === 429) {
    throw new Error("GitHub rate limit reached. Add a GitHub token in the app to raise it, or try again later.");
  }
  if (res.status === 404) throw new Error("GitHub user or repo not found.");
  if (!res.ok) throw new Error(`GitHub request failed (${res.status}).`);
  return (await res.json()) as T;
}

async function ghRaw(url: string, token?: string): Promise<string> {
  const res = await fetch(url, { headers: ghHeaders(token, true) });
  if (!res.ok) return "";
  return await res.text();
}

function commitCountFromLink(link: string | null): number {
  if (!link) return 0;
  const m = link.match(/[?&]page=(\d+)>;\s*rel="last"/);
  return m ? parseInt(m[1], 10) : 0;
}

export async function fetchGithubEvidence(
  username: string,
  token?: string,
  maxRepos = 4,
): Promise<GithubEvidence> {
  const user = await ghJson<{ name?: string; bio?: string; public_repos?: number }>(
    `https://api.github.com/users/${username}`,
    token,
  );

  interface RawRepo {
    name: string;
    description?: string;
    html_url: string;
    homepage?: string;
    language?: string;
    stargazers_count?: number;
    topics?: string[];
    pushed_at?: string;
    fork?: boolean;
    archived?: boolean;
    owner: { login: string };
  }
  const repos = await ghJson<RawRepo[]>(
    `https://api.github.com/users/${username}/repos?sort=pushed&per_page=40`,
    token,
  );

  const picked = repos
    .filter((r) => !r.fork && !r.archived)
    .sort(
      (a, b) =>
        (b.stargazers_count ?? 0) - (a.stargazers_count ?? 0) ||
        (b.pushed_at ?? "").localeCompare(a.pushed_at ?? ""),
    )
    .slice(0, maxRepos);

  const detailed: RepoEvidence[] = [];
  for (const r of picked) {
    const owner = r.owner.login;
    const [languages, readme, contents, commitsRes] = await Promise.all([
      ghJson<Record<string, number>>(`https://api.github.com/repos/${owner}/${r.name}/languages`, token).catch(() => ({})),
      ghRaw(`https://api.github.com/repos/${owner}/${r.name}/readme`, token).catch(() => ""),
      ghJson<{ name: string; type: string }[]>(`https://api.github.com/repos/${owner}/${r.name}/contents`, token).catch(() => []),
      fetch(`https://api.github.com/repos/${owner}/${r.name}/commits?per_page=1`, { headers: ghHeaders(token) }).catch(() => null),
    ]);

    const files = (contents ?? []).map((c) => c.name);
    const hasTests = files.some((f) => /^(tests?|__tests__|spec)$/i.test(f) || /\.(test|spec)\./i.test(f));
    const hasCI = files.includes(".github") || files.some((f) => /^(\.travis\.yml|\.circleci|azure-pipelines\.yml)$/i.test(f));
    const langs = Object.entries(languages ?? {})
      .sort((a, b) => b[1] - a[1])
      .map(([l]) => l);

    detailed.push({
      name: r.name,
      description: r.description ?? "",
      url: r.html_url,
      homepage: r.homepage ?? "",
      primaryLanguage: r.language ?? langs[0] ?? "",
      languages: langs,
      stars: r.stargazers_count ?? 0,
      topics: r.topics ?? [],
      pushedAt: r.pushed_at ?? "",
      commitCount: commitsRes ? commitCountFromLink(commitsRes.headers.get("link")) : 0,
      hasTests,
      hasCI,
      readmeSnippet: readme.slice(0, 2000),
      topLevelFiles: files.slice(0, 40),
    });
  }

  return {
    username,
    name: user.name ?? "",
    bio: user.bio ?? "",
    publicRepos: user.public_repos ?? repos.length,
    repos: detailed,
  };
}

/** Compact, model-friendly rendering of the evidence. */
export function evidenceToText(ev: GithubEvidence): string {
  const lines: string[] = [
    `GitHub @${ev.username}${ev.name ? ` (${ev.name})` : ""} — ${ev.publicRepos} public repos. ${ev.bio}`,
  ];
  for (const r of ev.repos) {
    lines.push(
      `\n### ${r.name} — ${r.url}\n` +
        `desc: ${r.description}\n` +
        `languages: ${r.languages.join(", ") || r.primaryLanguage}\n` +
        `stars: ${r.stars} | pushed: ${r.pushedAt} | commits(approx): ${r.commitCount || "?"}\n` +
        `tests: ${r.hasTests ? "yes" : "no"} | CI: ${r.hasCI ? "yes" : "no"} | demo/deploy: ${r.homepage || "none"}\n` +
        `top-level: ${r.topLevelFiles.join(", ")}\n` +
        `README (excerpt):\n${r.readmeSnippet}`,
    );
  }
  return lines.join("\n");
}
