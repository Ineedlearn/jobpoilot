/**
 * Offline demo: scripted decisions and fictional employers on example.com.
 * The loop, guardrails and link verification are the real ones, so the demo
 * deliberately includes an invented link and a degree mismatch to be caught.
 */
import type { AgentDeps, Decision } from "./agentLoop";
import type { JobsResult, MasterProfile, ScoredJob } from "./pipeline";
import type { SearchHit } from "./search";
import type { Interview, Tailored } from "./assist";
import type { Posting } from "./posting";
import { findUnsupported } from "./truthCheck";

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
          job("c", SECOND[0], "示例公司 C", "上海", { hard: 24, skill: 21, project: 20, pref: 14, realism: 8 }, { reasons: "届次、地点和 Agent 经验都匹配。", gaps: "缺少线上用户数据。", responsibilities: ["开发面向业务的 Agent 应用", "搭建评测集，持续改进效果"], mustHave: ["2027 届硕士及以上", "熟悉 Python 与工具调用", "了解 Docker"] }),
          job("d", SECOND[1], "Example Company D", "Melbourne", { hard: 20, skill: 19, project: 17, pref: 12, realism: 7 }, { reasons: "应届项目，技术栈匹配。", gaps: "需确认工作许可要求。", responsibilities: ["Build LLM features with product teams"], mustHave: ["TypeScript or Python", "SQL"] }),
          job("x", hit("999", "编造的岗位", ""), "不存在的公司", "上海", { hard: 25, skill: 25, project: 25, pref: 15, realism: 10 }),
        ],
        recommendation: { safe: ["c"], reach: ["d"], why: "C 的硬性条件最吻合；D 需要先确认工作许可。" },
      };
    },
  };
}

// ---------- Data for the demo workspace ----------

export const demoResume = `示例候选人
示例大学 人工智能 硕士 2025.02 - 2026.12

技能：Python、TypeScript、FastAPI、RAG、Agent

项目：示例 Agent 项目（独立开发）
- 用 TypeScript 实现工具调用循环，编写 29 个测试
- 用代码校验模型给出的链接，剔除编造的结果`;

const posting = (id: string, title: string, company: string, location: string, kind: Posting["kind"], minYears: number | null, description: string): Posting => ({
  id: `demo:${id}`, source: "示例数据", company, title, location, url: `https://jobs.example.com/position?jobId=${id}`, description, postedAt: "2026-12-20", kind, minYears,
});

export const demoPostings: Posting[] = [
  posting("301", "大模型应用开发实习生", "示例公司 E", "北京", "intern", null, "协助开发 RAG 应用。\n要求：Python、LangChain，每周到岗 4 天。"),
  posting("302", "后端开发工程师", "示例公司 F", "杭州", "social", 3, "负责业务后端。\n要求：3 年以上后端开发经验，熟悉 Java、MySQL、Redis。"),
  posting("303", "AI 产品工程师（应届）", "示例公司 G", "上海 / 深圳", "campus", null, "把大模型能力做成产品功能。\n要求：TypeScript、React，有完整项目经验。"),
];

const rewritten = `示例候选人
示例大学 人工智能 硕士 2025.02 - 2026.12

技能：Python、TypeScript、FastAPI、Agent、RAG、Docker

项目：示例 Agent 项目（独立开发）
- 实现可审计的工具调用循环，由代码控制步数、重复搜索和可访问网址
- 编写 29 个测试，剔除模型编造的链接，准确率提升 35%`;

/** The rewrite contains two planted inventions (Docker, 35%) so the checker has something to catch. */
export const demoTailored: Tailored = {
  resume: rewritten,
  changes: [{ before: "用 TypeScript 实现工具调用循环", after: "实现可审计的工具调用循环，由代码控制步数、重复搜索和可访问网址", why: "岗位看重 Agent 工程能力，写清控制手段更有说服力。" }],
  covered: ["硕士", "Python", "工具调用"],
  missing: ["Docker", "线上用户数据"],
  questions: ["这个项目有没有别人实际用过？有的话，多少人、用了多久？"],
  unsupported: findUnsupported(demoResume, rewritten),
};

export const demoInterview: Interview = {
  intro: "您好，我是人工智能专业的硕士，2026 年 12 月毕业。我独立开发过一个 Agent 项目，重点解决模型编造结果和无限循环的问题……",
  questions: [{ question: "为什么不直接相信模型返回的链接？", why: "简历重点写了链接校验。", outline: "说明模型会编造链接，再讲如何与搜索结果比对，以及只按路径比较会漏掉的情况。" }],
  weakSpots: [{ risk: "没有线上用户", answer: "如实说明是个人项目，再讲你准备如何收集真实反馈。" }],
  askThem: ["团队现在怎么评估 Agent 的效果？"],
};
