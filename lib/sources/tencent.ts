/** Tencent's own careers site (social hiring). Campus hiring is on join.qq.com and is not covered. */
import { detectKind, parseMinYears, toDate, type Posting } from "../posting";
import { getJson } from "./http";

const API = "https://careers.tencent.com/tencentcareer/api/post";
const PREFIX = "tencent:";

interface TencentPost {
  PostId: string;
  RecruitPostName: string;
  LocationName?: string;
  BGName?: string;
  Responsibility?: string;
  Requirement?: string;
  LastUpdateTime?: string;
  RequireWorkYearsName?: string;
  PostURL?: string;
}

/** Overseas jobs apply through Tencent's Workday site, so prefer the link Tencent gives when it is one of theirs. */
function jobUrl(p: TencentPost): string {
  try {
    const url = new URL(p.PostURL ?? "");
    if (url.host === "tencent.wd1.myworkdayjobs.com") return url.href;
  } catch {
    // Missing or malformed: build the standard link below.
  }
  return `https://careers.tencent.com/jobdesc.html?postId=${encodeURIComponent(p.PostId)}`;
}

function minYears(p: TencentPost, text: string): number | null {
  if (p.RequireWorkYearsName === "不限") return 0;
  return parseMinYears(p.RequireWorkYearsName || text);
}

function toPosting(p: TencentPost): Posting {
  const description = [
    p.Responsibility && `工作职责\n${p.Responsibility}`,
    p.Requirement && `岗位要求\n${p.Requirement}`,
    p.RequireWorkYearsName && `经验：${p.RequireWorkYearsName}`,
  ].filter(Boolean).join("\n\n");
  return {
    id: `${PREFIX}${p.PostId}`,
    source: "腾讯招聘",
    company: p.BGName ? `腾讯 ${p.BGName}` : "腾讯",
    title: p.RecruitPostName,
    location: p.LocationName ?? "",
    url: jobUrl(p),
    description,
    postedAt: toDate(p.LastUpdateTime),
    kind: detectKind(p.RecruitPostName, description),
    minYears: minYears(p, description),
    partial: !p.Requirement,
  };
}

export async function searchTencent(keyword: string): Promise<Posting[]> {
  const params = new URLSearchParams({ pageIndex: "1", pageSize: "50", keyword, language: "zh-cn", area: "cn" });
  const data = await getJson<{ Data?: { Posts?: TencentPost[] | null } }>(`${API}/Query?${params}`);
  if (!data.Data) throw new Error("返回格式变了，需要更新适配");
  return (data.Data.Posts ?? []).filter((p) => p.PostId && p.RecruitPostName).map(toPosting);
}

export async function tencentDetail(id: string): Promise<Posting | null> {
  if (!id.startsWith(PREFIX)) return null;
  const params = new URLSearchParams({ postId: id.slice(PREFIX.length), language: "zh-cn" });
  const data = await getJson<{ Data?: TencentPost | null }>(`${API}/ByPostId?${params}`);
  if (!data.Data?.RecruitPostName) throw new Error("岗位可能已下线");
  return { ...toPosting(data.Data), partial: false };
}
