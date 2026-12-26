/** Catches claims in a rewritten résumé that the original does not support. */
import { skillsIn } from "./screen";

const NUMBER = /\d+(?:[.,]\d+)*\s*(?:%|％|万|亿|k\b)?/gi;

function numbers(text: string): Set<string> {
  // "1." at the start of a line is list numbering, not a claim.
  const body = text.replace(/^\s*\d+[.)、]\s/gm, " ");
  return new Set((body.match(NUMBER) ?? []).map((n) => n.replace(/[\s,]/g, "").replace("％", "%").toLowerCase()));
}

export interface Unsupported {
  numbers: string[];
  skills: string[];
}

export function findUnsupported(original: string, rewritten: string): Unsupported {
  const known = numbers(original);
  // 2026.06 written as 2026年6月 is the same fact.
  const parts = new Set([...known].flatMap((n) => n.split(".").flatMap((p) => [p, p.replace(/^0+(?=\d)/, "")])));
  const mine = new Set(skillsIn(original));
  return {
    numbers: [...numbers(rewritten)].filter((n) => !known.has(n) && !n.split(".").every((p) => parts.has(p) || parts.has(p.replace(/^0+(?=\d)/, "")))),
    skills: skillsIn(rewritten).filter((s) => !mine.has(s)),
  };
}
