import { askJson, askText, type LLMConfig } from "./llm";

/**
 * job-pilot core capabilities (Phase 1), all LLM-powered and server-only.
 * Every function takes an optional LLMConfig so the caller can pick the
 * provider/model/key per request (Claude, DeepSeek, or any OpenAI-compatible).
 *
 *   suggestJobSearch    résumé            -> job-board search query (Phase 2)
 *   parseResume         raw résumé text   -> structured JSON
 *   parseJob            raw JD text       -> structured requirements
 *   matchResumeToJob    résumé × JD       -> fit score + gaps
 *   tailorResume        résumé + JD       -> rewritten résumé (Markdown)
 *   writeCoverLetter    résumé + JD       -> cover letter (Markdown)
 *   generateInterviewPrep  JD             -> interview + coding questions
 */

export interface StructuredResume {
  name?: string;
  headline?: string;
  yearsExperience?: number;
  skills: string[];
  experience: { company: string; role: string; period?: string; highlights: string[] }[];
  education: { school: string; degree?: string; period?: string }[];
}

export interface ParsedJob {
  title?: string;
  company?: string;
  location?: string;
  mustHave: string[];
  niceToHave: string[];
  keywords: string[];
  summary: string;
}

export interface MatchResult {
  score: number; // 0-100
  strengths: string[];
  gaps: string[];
  reasoning: string;
}

export interface InterviewPrep {
  interview: { q: string; a: string }[];
  coding: { q: string; hint: string }[];
}

export interface JobSearchQuery {
  what: string; // 2-4 role keywords for a job board
  where: string; // city/region, or "" if not evident
}

/** Output-language instruction appended to prose prompts. */
function langNote(llm?: LLMConfig): string {
  return llm?.lang === "zh" ? " Write all output in Simplified Chinese (简体中文)." : "";
}

/** Turn a résumé into a concise job-board search query. */
export async function suggestJobSearch(resume: string, llm?: LLMConfig): Promise<JobSearchQuery> {
  return askJson<JobSearchQuery>({
    llm,
    system: "You turn a résumé into a concise job-board search query.",
    prompt: `From this résumé, propose a short search. "what" = 2-4 key role/skill keywords (space-separated). "where" = a city or region if clearly evident, else an empty string.\n\n${resume}`,
    maxTokens: 500,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: { what: { type: "string" }, where: { type: "string" } },
      required: ["what", "where"],
    },
  });
}

export async function parseResume(rawText: string, llm?: LLMConfig): Promise<StructuredResume> {
  return askJson<StructuredResume>({
    llm,
    system:
      "You extract structured data from résumés. Output only fields supported by the text; do not invent experience.",
    prompt: `Extract this résumé into structured JSON:\n\n${rawText}`,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string" },
        headline: { type: "string" },
        yearsExperience: { type: "number" },
        skills: { type: "array", items: { type: "string" } },
        experience: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              company: { type: "string" },
              role: { type: "string" },
              period: { type: "string" },
              highlights: { type: "array", items: { type: "string" } },
            },
            required: ["company", "role", "highlights"],
          },
        },
        education: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              school: { type: "string" },
              degree: { type: "string" },
              period: { type: "string" },
            },
            required: ["school"],
          },
        },
      },
      required: ["skills", "experience", "education"],
    },
  });
}

export async function parseJob(rawText: string, llm?: LLMConfig): Promise<ParsedJob> {
  return askJson<ParsedJob>({
    llm,
    system: "You extract structured hiring requirements from a job description (JD).",
    prompt: `Extract this job description into structured JSON:\n\n${rawText}`,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        company: { type: "string" },
        location: { type: "string" },
        mustHave: { type: "array", items: { type: "string" } },
        niceToHave: { type: "array", items: { type: "string" } },
        keywords: { type: "array", items: { type: "string" } },
        summary: { type: "string" },
      },
      required: ["mustHave", "niceToHave", "keywords", "summary"],
    },
  });
}

export async function matchResumeToJob(
  resume: StructuredResume,
  job: ParsedJob,
  llm?: LLMConfig,
): Promise<MatchResult> {
  return askJson<MatchResult>({
    llm,
    system:
      "You are a technical recruiter. Score how well a candidate fits a role honestly, based only on evidence in the résumé." +
      langNote(llm),
    prompt: `Résumé (JSON):\n${JSON.stringify(resume)}\n\nJob (JSON):\n${JSON.stringify(
      job,
    )}\n\nScore the fit 0-100 and list concrete strengths and gaps.`,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        score: { type: "integer" },
        strengths: { type: "array", items: { type: "string" } },
        gaps: { type: "array", items: { type: "string" } },
        reasoning: { type: "string" },
      },
      required: ["score", "strengths", "gaps", "reasoning"],
    },
  });
}

export async function tailorResume(
  resumeRawText: string,
  job: ParsedJob,
  llm?: LLMConfig,
  instruction?: string,
): Promise<string> {
  const req = instruction?.trim()
    ? `\n\n=== CANDIDATE'S REQUEST (honor it as long as it stays truthful) ===\n${instruction.trim()}`
    : "";
  return askText({
    llm,
    system:
      "You tailor résumés to a specific job. Reorder and rephrase to surface relevant experience and the job's keywords, but NEVER fabricate experience, employers, or credentials. Output Markdown." +
      langNote(llm),
    prompt: `Tailor this résumé for the job below. Keep every claim truthful to the original.\n\n=== ORIGINAL RÉSUMÉ ===\n${resumeRawText}\n\n=== JOB ===\n${JSON.stringify(
      job,
    )}${req}`,
    maxTokens: 6000,
  });
}

export async function writeCoverLetter(
  resume: StructuredResume,
  job: ParsedJob,
  llm?: LLMConfig,
  instruction?: string,
): Promise<string> {
  const req = instruction?.trim() ? `\n\nCandidate's request: ${instruction.trim()}` : "";
  return askText({
    llm,
    system:
      "You write concise, specific cover letters (max ~250 words). No clichés, no fabrication. Output Markdown." +
      langNote(llm),
    prompt: `Write a cover letter for this candidate and job.\n\nCandidate:\n${JSON.stringify(
      resume,
    )}\n\nJob:\n${JSON.stringify(job)}${req}`,
    maxTokens: 2000,
  });
}

export async function generateInterviewPrep(job: ParsedJob, llm?: LLMConfig): Promise<InterviewPrep> {
  return askJson<InterviewPrep>({
    llm,
    system:
      "You prepare candidates for interviews. Produce realistic, high-frequency questions for this specific role, with strong model answers / hints." +
      langNote(llm),
    prompt: `Given this job, produce interview questions (with model answers) and coding/written-test questions (with hints):\n\n${JSON.stringify(
      job,
    )}`,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        interview: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { q: { type: "string" }, a: { type: "string" } },
            required: ["q", "a"],
          },
        },
        coding: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { q: { type: "string" }, hint: { type: "string" } },
            required: ["q", "hint"],
          },
        },
      },
      required: ["interview", "coding"],
    },
    maxTokens: 8000,
  });
}
