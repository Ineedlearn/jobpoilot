import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// job-pilot data model (Phase 1)
// Flow: resume -> jobs (JD) -> matches -> applications -> interview_prep

/** The user's résumé, stored both as raw text and as Claude-parsed structured JSON. */
export const resumes = sqliteTable("resumes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userEmail: text("user_email").notNull(),
  // Original text the user pasted / uploaded.
  rawText: text("raw_text").notNull(),
  // Claude-structured résumé (JSON string: name, skills[], experience[], ...).
  structured: text("structured"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** A job posting (JD) — from a pasted link/text, a company page, or an aggregator API. */
export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userEmail: text("user_email").notNull(),
  source: text("source").notNull().default("manual"), // manual | adzuna | company_site | ...
  url: text("url"),
  title: text("title"),
  company: text("company"),
  location: text("location"),
  rawText: text("raw_text").notNull(), // full JD text
  // Claude-parsed requirements (JSON string: mustHave[], niceToHave[], keywords[], ...).
  parsed: text("parsed"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Claude's fit score between one résumé and one job. */
export const matches = sqliteTable("matches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  resumeId: integer("resume_id").notNull(),
  jobId: integer("job_id").notNull(),
  score: integer("score").notNull(), // 0-100
  // Claude's reasoning + gaps (JSON string: strengths[], gaps[], reasoning).
  analysis: text("analysis"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** A tailored résumé + cover letter for a specific job. Human sends the final application. */
export const applications = sqliteTable("applications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  resumeId: integer("resume_id").notNull(),
  jobId: integer("job_id").notNull(),
  tailoredResume: text("tailored_resume"), // Markdown
  coverLetter: text("cover_letter"), // Markdown
  status: text("status").notNull().default("draft"), // draft | ready | submitted
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** High-frequency interview & written-test questions generated for a job. */
export const interviewPrep = sqliteTable("interview_prep", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: integer("job_id").notNull(),
  // JSON string: { interview: [{q, a}], coding: [{q, hint}] }
  questions: text("questions").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
