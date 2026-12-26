import type { ScoredJob } from "../lib/pipeline";
import type { SearchHit } from "../lib/search";

export const hit = (url: string, title = "Engineer"): SearchHit => ({ title, url, snippet: "" });

export const job = (extra: Partial<ScoredJob> = {}): ScoredJob => ({
  id: "1", company: "Co", title: "Engineer", location: "Shanghai", employmentType: "", recruitType: "", gradYear: "",
  postedOrUpdated: "", responsibilities: [], mustHave: [], niceToHave: [], officialUrl: "https://a.example.com/1", platformUrl: "",
  source: "", stillOpen: "yes", score: 0, sub: { hard: 20, skill: 20, project: 20, pref: 10, realism: 5 }, level: "",
  locationMatch: "yes", degreeMatch: "yes", reasons: "", gaps: "", ...extra,
});

export const result = (...jobs: ScoredJob[]) => ({ jobs, recommendation: { safe: [] as string[], reach: [] as string[], why: "" } });
