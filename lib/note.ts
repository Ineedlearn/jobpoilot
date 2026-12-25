import type { VerifiedResult } from "./verify";

/** One line telling the user what was checked, what was dropped, and what was not verified. */
export function resultNote(run: VerifiedResult & { hitCount: number }, lang?: "en" | "zh"): string {
  const { noRealLink, mismatch } = run.dropped;
  if (lang === "en") {
    return (
      `${run.hitCount} search results, ${run.jobs.length} jobs kept. The final scoring removed ${noRealLink} without a real link and ` +
      `${mismatch} with the wrong location or degree. Listings can still be closed: check the link before applying.`
    );
  }
  return (
    `共 ${run.hitCount} 条搜索结果，保留 ${run.jobs.length} 个岗位；最后一次打分剔除 ${noRealLink} 个没有真实链接的、` +
    `${mismatch} 个地点或学历不符的。岗位可能已关闭，投递前请打开链接确认。`
  );
}
