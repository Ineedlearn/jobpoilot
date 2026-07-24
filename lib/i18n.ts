export type Lang = "en" | "zh";

export const translations = {
  en: {
    subtitle:
      "Paste your résumé and a job description. Get a fit score, a tailored résumé, a cover letter, and interview prep — powered by Claude or DeepSeek.",
    loadExample: "Load example",
    langLabel: "中文",

    providerTitle: "🤖 Model provider",
    usingOwnKey: "using your own key",
    optionalKey: "optional (falls back to server key)",
    show: "Show",
    hide: "Hide",
    modelDefault: (m: string) => `Model (default ${m})`,
    baseUrlPlaceholder: "Base URL (e.g. https://api.openai.com/v1)",
    saveKey: "Save in this browser",
    remove: "Remove",
    providerNote:
      "Stored only in this browser and sent with each request for that call only — never saved on the server.",

    findJobs: "🔎 Find jobs",
    findJobsNote: "search Adzuna (optional). Leave keywords empty to derive them from your résumé.",
    keywords: "Keywords (e.g. frontend react)",
    location: "Location (e.g. Berlin)",
    search: "Search",
    searchSuggest: "Suggest from résumé & search",
    searching: "Searching…",
    adzunaNote:
      "Adzuna covers many countries but not mainland China. Needs ADZUNA_APP_ID / ADZUNA_APP_KEY on the server.",
    noJobs: "No jobs found — try different keywords.",
    useJd: "Use this JD →",
    open: "Open ↗",

    resumeLabel: "Your résumé",
    resumePlaceholder: "Paste your résumé text — or drop a PDF / DOCX / TXT file here…",
    jdLabel: "Job description",
    jdPlaceholder: "Paste the JD (or the text from the job posting)…",
    dropHere: "Drop file to parse",
    parsing: "Parsing file…",

    requirementLabel: "Your request (optional)",
    requirementPlaceholder:
      "Tell the model how to tailor it — e.g. “emphasize leadership”, “keep to one page”, “highlight cloud skills”.",

    analyze: "Analyze & tailor",
    analyzing: "Analyzing… (runs several model calls)",
    via: "via",

    fitScore: "Fit score",
    of100: "/ 100",
    notSaved: "(not saved — D1 not wired locally)",
    strengths: "Strengths",
    gaps: "Gaps",
    tailoredResume: "Tailored résumé",
    coverLetter: "Cover letter",
    copy: "Copy",
    copied: "Copied ✓",
    interviewPrep: "Interview prep",
    hfInterview: "High-frequency interview questions",
    codingTests: "Coding / written-test questions",
    hint: "Hint",
  },

  zh: {
    subtitle:
      "粘贴你的简历和职位描述（JD），得到匹配度评分、定制简历、求职信和面试题 —— 由 Claude 或 DeepSeek 驱动。",
    loadExample: "载入示例",
    langLabel: "EN",

    providerTitle: "🤖 模型提供方",
    usingOwnKey: "使用你自己的 Key",
    optionalKey: "可选（缺省时用服务端 Key）",
    show: "显示",
    hide: "隐藏",
    modelDefault: (m: string) => `模型（默认 ${m}）`,
    baseUrlPlaceholder: "Base URL（如 https://api.openai.com/v1）",
    saveKey: "保存到本浏览器",
    remove: "移除",
    providerNote: "仅保存在本浏览器，并只在当次请求中发送 —— 绝不保存到服务端。",

    findJobs: "🔎 搜索职位",
    findJobsNote: "搜索 Adzuna（可选）。关键词留空则自动从简历推导。",
    keywords: "关键词（如 frontend react）",
    location: "地点（如 Berlin）",
    search: "搜索",
    searchSuggest: "从简历推导并搜索",
    searching: "搜索中…",
    adzunaNote: "Adzuna 覆盖多国但不含中国大陆。需在服务端配置 ADZUNA_APP_ID / ADZUNA_APP_KEY。",
    noJobs: "未找到职位 —— 换个关键词试试。",
    useJd: "用作 JD →",
    open: "打开 ↗",

    resumeLabel: "你的简历",
    resumePlaceholder: "粘贴简历文本，或把 PDF / DOCX / TXT 文件拖到这里…",
    jdLabel: "职位描述（JD）",
    jdPlaceholder: "粘贴 JD（或职位帖子的文本）…",
    dropHere: "松开以解析文件",
    parsing: "正在解析文件…",

    requirementLabel: "你的需求（可选）",
    requirementPlaceholder:
      "告诉模型怎么改 —— 如“突出领导力”“精简到一页”“强调云技能”。",

    analyze: "分析并定制",
    analyzing: "分析中…（会调用多次模型）",
    via: "使用",

    fitScore: "匹配度评分",
    of100: "/ 100",
    notSaved: "（未保存 —— 本地未接入 D1）",
    strengths: "优势",
    gaps: "差距",
    tailoredResume: "定制简历",
    coverLetter: "求职信",
    copy: "复制",
    copied: "已复制 ✓",
    interviewPrep: "面试准备",
    hfInterview: "高频面试题",
    codingTests: "笔试 / 编程题",
    hint: "提示",
  },
} as const;
