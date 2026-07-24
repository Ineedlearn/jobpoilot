import { askJson, askText } from "./anthropic";

/**
 * job-pilot core capabilities (Phase 1), all Claude-powered and server-only.
 *
 *   1. parseResume            raw résumé text  -> structured JSON
 *   2. parseJob               raw JD text      -> structured requirements
 *   3. matchResumeToJob       résumé × JD      -> fit score + gaps
 *   4. tailorResume           résumé + JD      -> rewritten résumé (Markdown)
 *   5. writeCoverLetter       résumé + JD      -> cover letter (Markdown)
 *   6. generateInterviewPrep  JD               -> interview + coding questions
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

export async function parseResume(rawText: string, apiKey?: string): Promise<StructuredResume> {
  return askJson<StructuredResume>({
    apiKey,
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

export async function parseJob(rawText: string, apiKey?: string): Promise<ParsedJob> {
  return askJson<ParsedJob>({
    apiKey,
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
  apiKey?: string,
): Promise<MatchResult> {
  return askJson<MatchResult>({
    apiKey,
    system:
      "You are a technical recruiter. Score how well a candidate fits a role honestly, based only on evidence in the résumé.",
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
  apiKey?: string,
): Promise<string> {
  return askText({
    apiKey,
    system:
      "You tailor résumés to a specific job. Reorder and rephrase to surface relevant experience and the job's keywords, but NEVER fabricate experience, employers, or credentials. Output Markdown.",
    prompt: `Tailor this résumé for the job below. Keep every claim truthful to the original.\n\n=== ORIGINAL RÉSUMÉ ===\n${resumeRawText}\n\n=== JOB ===\n${JSON.stringify(
      job,
    )}`,
    maxTokens: 6000,
  });
}

export async function writeCoverLetter(
  resume: StructuredResume,
  job: ParsedJob,
  apiKey?: string,
): Promise<string> {
  return askText({
    apiKey,
    system:
      "You write concise, specific cover letters (max ~250 words). No clichés, no fabrication. Output Markdown.",
    prompt: `Write a cover letter for this candidate and job.\n\nCandidate:\n${JSON.stringify(
      resume,
    )}\n\nJob:\n${JSON.stringify(job)}`,
    maxTokens: 2000,
  });
}

export async function generateInterviewPrep(job: ParsedJob, apiKey?: string): Promise<InterviewPrep> {
  return askJson<InterviewPrep>({
    apiKey,
    system:
      "You prepare candidates for interviews. Produce realistic, high-frequency questions for this specific role, with strong model answers / hints.",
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
