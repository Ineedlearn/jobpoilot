/**
 * Offline demo: scripted decisions and fictional employers on example.com.
 * The loop, guardrails and link verification are the real ones, so the demo
 * deliberately includes an invented link and a degree mismatch to be caught.
 */
import type { AgentDeps, Decision } from "./agentLoop";
import type { JobsResult, MasterProfile, ScoredJob } from "./pipeline";
import type { SearchHit } from "./search";

export const demoProfile: MasterProfile = {
  name: "示例候选人",
  education: [{ school: "示例大学", degree: "Master", major: "Artificial Intelligence", period: "2025-2026" }],
  gradTime: "2026.12",
  skills: ["Python", "TypeScript", "FastAPI", "LLM applications", "RAG"],
  projectEvidence: [
    { name: "示例 Agent 项目", stack: ["TypeScript"], role: "Developer", evidence: "Tool-calling loop with tests", gaps: "No production users" },
  ],
  internships: [],
  interests: ["Agent engineering"],
  targetLocations: ["上海", "Melbourne"],
  hardConstraints: ["2027 届校招"],
  strengths: ["LLM application development"],
  weaknesses: ["Limited production experience"],
  avoidDirections: ["Research roles requiring top-tier papers"],
  recommendDirections: ["AI application engineer"],
};

const hit = (id: string, title: string, snippet: string): SearchHit => ({
  title,
  url: `https://jobs.example.com/position?jobId=${id}`,
  snippet,
});

const FIRST = [
  hit("101", "AI 应用工程师（示例公司 A）", "上海，社招，要求 5 年以上经验"),
  hit("102", "大模型算法研究员（示例公司 B）", "上海，要求博士学历及顶会论文"),
];
const SECOND = [
  hit("201", "Agent 开发工程师 2027 校招（示例公司 C）", "上海，硕士及以上，熟悉 Python 与工具调用"),
  hit("202", "Graduate AI Engineer (Example Company D)", "Melbourne graduate program, TypeScript or Python"),
];

const job = (id: string, h: SearchHit, company: string, location: string, sub: ScoredJob["sub"], extra: Partial<ScoredJob> = {}): ScoredJob => ({
  id,
  company,
  title: h.title,
  location,
  employmentType: "full-time",
  recruitType: "campus",
  gradYear: "2027",
  postedOrUpdated: "",
  responsibilities: [],
  mustHave: ["Python"],
  niceToHave: [],
  officialUrl: h.url,
  platformUrl: "",
  source: "示例数据",
  stillOpen: "uncertain",
  score: 0,
  sub,
  level: "",
  locationMatch: "yes",
  degreeMatch: "yes",
  reasons: "",
  gaps: "",
  ...extra,
});

const none = { safe: [], reach: [], why: "" };

const SCRIPT: Decision[] = [
  { action: "search_jobs", input: "AI 应用工程师 上海", reason: "先用最直接的岗位名搜索。" },
  { action: "score_jobs", input: "", reason: "看看这批结果是否匹配。" },
  { action: "search_jobs", input: "Agent 开发 2027 校招 上海 Melbourne graduate", reason: "没有高分岗位，改搜校招并加上墨尔本。" },
  { action: "fetch_page", input: SECOND[0].url, reason: "摘要没写清要求，打开原文确认。" },
  { action: "score_jobs", input: "", reason: "已有新证据，重新打分。" },
  { action: "finish", input: "", reason: "已有两个高匹配岗位，继续搜索收益不大。" },
];

export function demoDeps(delayMs = 600): AgentDeps {
  let turn = 0;
  let searches = 0;
  let scorings = 0;
  const pause = () => new Promise((resolve) => setTimeout(resolve, delayMs));

  return {
    async decide() {
      await pause();
      return SCRIPT[Math.min(turn++, SCRIPT.length - 1)];
    },
    async search() {
      return searches++ === 0 ? FIRST : SECOND;
    },
    async fetchPage() {
      return "岗位：Agent 开发工程师（示例）。面向 2027 届硕士。要求 Python、工具调用、评测经验。工作地点：上海。";
    },
    async score(): Promise<JobsResult> {
      if (scorings++ === 0) {
        return {
          jobs: [
            job("a", FIRST[0], "示例公司 A", "上海", { hard: 5, skill: 18, project: 14, pref: 10, realism: 2 }, { recruitType: "social", reasons: "技能相关。", gaps: "要求 5 年经验。" }),
            job("b", FIRST[1], "示例公司 B", "上海", { hard: 5, skill: 10, project: 8, pref: 3, realism: 1 }, { degreeMatch: "no" }),
          ],
          recommendation: none,
        };
      }
      return {
        jobs: [
          job("c", SECOND[0], "示例公司 C", "上海", { hard: 24, skill: 21, project: 20, pref: 14, realism: 8 }, { reasons: "届次、地点和 Agent 经验都匹配。", gaps: "缺少线上用户数据。" }),
          job("d", SECOND[1], "Example Company D", "Melbourne", { hard: 20, skill: 19, project: 17, pref: 12, realism: 7 }, { reasons: "应届项目，技术栈匹配。", gaps: "需确认工作许可要求。" }),
          job("x", hit("999", "编造的岗位", ""), "不存在的公司", "上海", { hard: 25, skill: 25, project: 25, pref: 15, realism: 10 }),
        ],
        recommendation: { safe: ["c"], reach: ["d"], why: "C 的硬性条件最吻合；D 需要先确认工作许可。" },
      };
    },
  };
}
