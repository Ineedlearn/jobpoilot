/** Instant screening in plain code: no model, no cost, same answer every time. */
import type { JobKind, Posting } from "./posting";

/** Terms people use interchangeably, so one keyword finds Chinese and English ads. */
const SYNONYMS = [
  ["agent", "智能体"],
  ["ai", "人工智能"],
  ["大模型", "llm", "语言模型"],
  ["机器学习", "machine learning", "ml"],
  ["算法", "algorithm"],
  ["后端", "后台", "backend", "back-end"],
  ["前端", "frontend", "front-end"],
  ["全栈", "full stack", "fullstack", "full-stack"],
  ["数据分析", "data analyst", "data analysis"],
  ["数据科学", "data scientist", "data science"],
  ["实习", "intern"],
  ["校招", "应届", "graduate", "new grad"],
  ["开发", "工程师", "engineer", "developer"],
];

const CITIES: [string, RegExp][] = [
  ["上海", /上海|shanghai/i],
  ["北京", /北京|beijing/i],
  ["深圳", /深圳|shenzhen/i],
  ["广州", /广州|guangzhou/i],
  ["杭州", /杭州|hangzhou/i],
  ["成都", /成都|chengdu/i],
  ["西安", /西安|xi'?an\b/i],
  ["武汉", /武汉|wuhan/i],
  ["香港", /香港|hong kong/i],
  ["新加坡", /新加坡|singapore/i],
  ["墨尔本", /墨尔本|melbourne/i],
  ["悉尼", /悉尼|sydney/i],
  ["远程", /远程|remote/i],
];
export const CITY_NAMES = CITIES.map(([name]) => name);

/** Latin terms need word edges ("ai" is not in "email"); Chinese ones do not. */
function contains(text: string, term: string): boolean {
  if (!/^[\x20-\x7e]+$/.test(term)) return text.includes(term);
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i").test(text);
}

export const splitTerms = (input: string) => input.toLowerCase().split(/[\s,，、;；]+/).filter(Boolean);

/** How many of the keywords the text mentions, counting synonyms as the same word. */
export function keywordHits(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  return terms.filter((t) => (SYNONYMS.find((group) => group.includes(t)) ?? [t]).some((s) => contains(lower, s))).length;
}

/** Pass location and title together: some sites list extra cities only in the title. */
export function inCity(location: string, city: string): boolean {
  const known = CITIES.find(([name]) => name === city);
  return known ? known[1].test(location) : location.toLowerCase().includes(city.toLowerCase());
}

/** Latin alternatives match whole words only: "Unity" is not in "opportunity", nor "Rust" in "trust". */
const SKILLS: [string, RegExp][] = Object.entries({
  Python: "python", Java: "java", JavaScript: "javascript|js", TypeScript: "typescript", "C++": "c\\+\\+", "C#": "c#",
  Go: "golang|go语言|go(?=\\s*[/、,，]\\s*(?:java|python|rust|c\\+\\+))", Rust: "rust", SQL: "(?:my|postgre|no)?sql",
  React: "react(?:\\.?js)?", Vue: "vue(?:\\.?js)?\\d?", "Node.js": "node\\.?js", FastAPI: "fastapi", Django: "django", Spring: "spring ?(?:boot|cloud|mvc)|spring(?=框架)",
  PyTorch: "pytorch", TensorFlow: "tensorflow", 大模型: "大模型|大语言模型|llms?|large language models?", Agent: "agents?|agentic|智能体",
  RAG: "rag|检索增强", 提示词: "prompts?|prompt engineering|提示词", 微调: "fine-?tun(?:e|ed|ing)|微调|q?lora|sft",
  强化学习: "强化学习|reinforcement learning|rlhf", 机器学习: "机器学习|machine learning", 深度学习: "深度学习|deep learning",
  NLP: "nlp|自然语言处理", 计算机视觉: "计算机视觉|computer vision", LangChain: "langchain|langgraph", MCP: "mcp",
  评测: "评测|evals?|benchmarks?", 推荐系统: "推荐系统|recommender systems?|recommendation systems?", Docker: "docker", Kubernetes: "kubernetes|k8s",
  Linux: "linux", Git: "git", AWS: "aws", Redis: "redis", Kafka: "kafka", 微服务: "微服务|microservices?", Unity: "unity(?:3d)?", Unreal: "unreal|ue[45]", Spark: "spark",
}).map(([name, source]) => [name, new RegExp(`(?<![a-z])(?:${source})(?![a-z])`, "i")]);

export function skillsIn(text: string): string[] {
  return SKILLS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

export interface Overlap {
  have: string[];
  missing: string[];
}

/** Which recognised skills in the ad also appear in the résumé. A hint for sorting, not a verdict. */
export function skillOverlap(posting: Posting, resume: string): Overlap {
  const mine = new Set(skillsIn(resume));
  const wanted = skillsIn(`${posting.title}\n${posting.description}`);
  return { have: wanted.filter((s) => mine.has(s)), missing: wanted.filter((s) => !mine.has(s)) };
}

export interface Filters {
  city: string;
  kind: JobKind | "";
  source: string;
  /** Hide ads that clearly ask for more than one year of experience. */
  juniorOnly: boolean;
}

export const NO_FILTERS: Filters = { city: "", kind: "", source: "", juniorOnly: false };

export function applyFilters(postings: Posting[], f: Filters): Posting[] {
  return postings.filter(
    (p) =>
      (!f.city || inCity(`${p.location} ${p.title}`, f.city)) &&
      (!f.kind || p.kind === f.kind) &&
      (!f.source || p.source === f.source) &&
      (!f.juniorOnly || ((p.minYears ?? 0) <= 1 && !/资深|高级|专家|负责人|总监|主管|主程|\bexpert\b|senior|staff|principal|director|head of|\blead\b/i.test(p.title))),
  );
}
