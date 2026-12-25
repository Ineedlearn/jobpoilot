# job-pilot

[中文](README.zh-CN.md)

Screens jobs against your résumé, then adapts the résumé to the job you want. It searches official career sites, imports jobs you found elsewhere, and checks each rewrite for invented claims. It never applies on your behalf.

![Demo: a rewritten résumé with two unsupported claims flagged](docs/demo.png)

*Demo mode: companies, jobs and AI output are scripted. The link checks and résumé check are the real code.*

## Quick start

Needs Node.js 22.13+.

```bash
npm install
npm run dev
```

Open the address it prints. The demo (**看示例**), career-site search, filters and import need no key. Matching, tailoring, interview prep and the agent need a model key, added under **设置**: Claude, DeepSeek or any OpenAI-compatible API.

## Where jobs come from

| Source | How | Notes |
|---|---|---|
| Tencent careers | Automatic | Social hiring and some internships; campus hiring (join.qq.com) is not covered |
| Companies on Greenhouse, Lever or Ashby | Automatic | Public job-board APIs; add companies in settings |
| Nowcoder and other career pages | Paste a link | Reads one page; pages behind a login or built by scripts may fail |
| BOSS Zhipin, Liepin | Bookmarklet or pasted text | The app never requests these sites |
| Announcements on the open web | Agent search | Needs a Tavily or Serper key |

BOSS's robots.txt disallows its search and listing pages, and Liepin answers programs with a CAPTCHA (checked 2026-12-25). The app therefore only handles pages you open yourself, and does not work around those limits.

## Screening and tailoring

1. **Filters** are plain code, instant and free: city, campus/intern/experienced, years required, skill overlap.
2. **Matching** uses the model on up to 10 jobs. It can only return ids of jobs already listed, so it cannot invent one. Code recomputes the total and caps it at 49 when a hard requirement is not met.
3. **Tailoring** is followed by a code check that flags numbers and common skills missing from the original résumé. It cannot catch every invention, such as an inflated role, so read the result before using it.

## How the agent works

```mermaid
flowchart LR
    P[Profile from résumé] --> D{Model picks an action}
    D -->|search_jobs| S[Career sites and web]
    D -->|fetch_page| F[Read a posting]
    D -->|score_jobs| V[Score, then verify in code]
    S --> D
    F --> D
    V --> D
    D -->|finish| R[Verified jobs]
```

The model chooses; code enforces:

| Risk | What the code does |
|---|---|
| Invented job links | Drops every job whose URL was not in the search results |
| Endless or repeated searching | 8-step budget; repeated queries are refused |
| Opening arbitrary URLs | Only opens search results; blocks private hosts and re-checks redirects |
| Inconsistent scores | Recomputes the total and level from the sub-scores |
| Stopping with unused results | Forces a final scoring step |

Decisions are plain JSON rather than provider-specific tool calls, so the same loop runs on every supported provider. A simpler **fixed pipeline** (write queries, search once, score once) is kept as the evaluation baseline.

Start reading at [`lib/agentLoop.ts`](lib/agentLoop.ts) and [`lib/verify.ts`](lib/verify.ts).

## Evaluation

**Not run yet, so there are no results to report.** The harness compares the agent with the fixed pipeline on job ads you label by hand. Both search the same frozen set, so web changes cannot affect the comparison.

1. Copy `evals/profile.example.json` to `evals/profile.json` and describe the candidate.
2. Create `evals/cases.jsonl` with at least 30 ads, in the format of `evals/cases.example.jsonl`. Label each `good`, `maybe` or `bad` before running anything.
3. Run `npm run eval:check`, then `npm run eval -- --runs 3`. This uses paid model calls.

It reports precision, recall, bad jobs shown, invented-link rate, time and tokens. Your profile, ads and raw results are git-ignored.

## Development

```bash
npm run check   # lint, typecheck, tests, build
npm start       # serve the production build locally
```

Tests make no network or model calls.

## Limitations

- Career-site APIs can change. A site that fails is listed in the app and does not affect the others.
- Years of experience and job type are read from text and can be wrong. Jobs that do not say are kept.
- Résumés export as Markdown; the original Word or PDF layout is not preserved.
- A verified link means the search engine returned it, not that the job is still open.
- The private-host check looks at host names. It does not detect a public name that resolves to a private address, so add network-level rules before hosting this publicly.
- Prompts tell the model to ignore instructions inside web pages, but that is not a guarantee. The agent's tools only search and read.
