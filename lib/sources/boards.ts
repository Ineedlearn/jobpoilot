/** Company career sites hosted on Greenhouse, Lever or Ashby, read through each vendor's public job-board API. */
import { htmlToText } from "../fetchPage";
import { detectKind, parseMinYears, toDate, type Posting } from "../posting";
import { getJson } from "./http";

export type BoardKind = "greenhouse" | "lever" | "ashby";
export interface Board {
  kind: BoardKind;
  slug: string;
  name: string;
}

const MAX_TEXT = 6000;

function posting(board: Board, raw: { id: string; title: string; location: string; url: string; text: string; date: unknown }): Posting {
  const description = raw.text.slice(0, MAX_TEXT);
  return {
    id: `${board.kind}:${board.slug}:${raw.id}`,
    source: `${board.name}官网`,
    company: board.name,
    title: raw.title,
    location: raw.location,
    url: raw.url,
    description,
    postedAt: toDate(raw.date),
    kind: detectKind(raw.title, description),
    minYears: parseMinYears(description),
  };
}

interface GreenhouseJob { id: number; title: string; absolute_url: string; location?: { name?: string }; content?: string; updated_at?: string }
interface LeverJob {
  id: string; text: string; hostedUrl: string; createdAt?: number; openingPlain?: string; descriptionBodyPlain?: string; descriptionPlain?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string }; lists?: { text: string; content: string }[];
}
interface AshbyJob {
  id: string; title: string; jobUrl: string; location?: string; secondaryLocations?: { location?: string }[]; descriptionPlain?: string;
  publishedAt?: string; isListed?: boolean;
}

const join = (places: (string | undefined)[]) => [...new Set(places.filter(Boolean))].join(" / ");

export async function fetchBoard(board: Board): Promise<Posting[]> {
  if (!/^[\w-]{1,60}$/.test(board.slug)) throw new Error("公司标识只能包含字母、数字、- 和 _");
  const slug = board.slug;

  if (board.kind === "greenhouse") {
    const data = await getJson<{ jobs?: GreenhouseJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
    return (data.jobs ?? []).map((j) =>
      // Greenhouse returns the ad as entity-encoded HTML, hence two passes.
      posting(board, { id: String(j.id), title: j.title, location: j.location?.name ?? "", url: j.absolute_url, text: htmlToText(htmlToText(j.content ?? "", 60_000), MAX_TEXT), date: j.updated_at }),
    );
  }
  if (board.kind === "lever") {
    const data = await getJson<LeverJob[]>(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    return data.map((j) => {
      const text = [j.openingPlain || j.descriptionPlain, j.descriptionBodyPlain, ...(j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`)];
      return posting(board, {
        id: j.id, title: j.text, url: j.hostedUrl, date: j.createdAt, text: text.filter(Boolean).join("\n\n"),
        location: join([j.categories?.location, ...(j.categories?.allLocations ?? [])]),
      });
    });
  }
  const data = await getJson<{ jobs?: AshbyJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
  return (data.jobs ?? []).filter((j) => j.isListed !== false).map((j) =>
    posting(board, {
      id: j.id, title: j.title, url: j.jobUrl, text: j.descriptionPlain ?? "", date: j.publishedAt,
      location: join([j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)]),
    }),
  );
}
