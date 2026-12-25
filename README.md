# job-pilot

[中文](README.zh-CN.md)

A job-search agent. It decides what to search, opens job pages, scores them against your profile, and changes approach when results are weak. It then tailors your résumé and prepares interviews. It never applies on your behalf.

![The agent's step trace in the offline demo](docs/demo.png)

*Offline demo: fictional jobs and scripted decisions. The loop and link checks are the real code.*

## Try it without an API key

Needs Node.js 22.13+.

```bash
npm install
npm run dev
```

Open the address it prints and press **看演示（无需 Key）**.

For real searches, add an LLM key (Anthropic, DeepSeek or any OpenAI-compatible API) and a Tavily or Serper key in the app's settings, or copy `.env.example` to `.env.local`.

## How it works

```mermaid
flowchart LR
    P[Profile from résumé + GitHub] --> D{Model picks an action}
    D -->|search_jobs| S[Web search]
    D -->|fetch_page| F[Read a posting]
    D -->|score_jobs| V[Score, then verify in code]
    S --> D
    F --> D
    V --> D
    D -->|finish| R[Verified jobs]
    R --> T[Tailored résumé and interview prep]
```

The model chooses; code enforces:

| Risk | What the code does |
|---|---|
| Invented job links | Drops every job whose URL was not in the search results |
| Endless or repeated searching | 8-step budget; repeated queries are refused |
| Opening arbitrary URLs | Only opens search results; blocks private hosts and re-checks redirects |
| Inconsistent scores | Recomputes the total and level from the sub-scores |
| Stopping with unused results | Forces a final scoring step |

Decisions are plain JSON rather than provider-specific tool calls, so the same loop runs on every supported provider. A simpler **fixed pipeline** (write queries, search once, score once) is kept as a baseline and can be selected in the app.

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

- Open-web search cannot reliably see listings inside Boss直聘, 猎聘 or 智联.
- Pages that need JavaScript or a login often cannot be read.
- A verified link means the search engine returned it, not that the job is still open.
- The private-host check looks at host names. It does not detect a public name that resolves to a private address, so add network-level rules before hosting this publicly.
- Prompts tell the model to ignore instructions inside web pages, but that is not a guarantee. The agent's tools only search and read.
