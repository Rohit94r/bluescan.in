import type { Category, CategoryScore, Check, ScanResult, Severity, TrustGrade } from "@/lib/types";

const POINTS: Record<Severity, number> = { critical: 30, high: 10, medium: 5, low: 2 };
const CATEGORY_WEIGHT: Record<Category, number> = { security: 50, email: 15, privacy: 10, seo: 15, content: 10 };
const CATEGORIES = Object.keys(CATEGORY_WEIGHT) as Category[];

/** Only pass, warn and fail count. "info" and "unknown" never help or hurt a score. */
export function scoreCategory(category: Category, checks: Check[]): CategoryScore {
  let earned = 0;
  let possible = 0;
  const tally = { pass: 0, warn: 0, fail: 0 };
  for (const check of checks) {
    if (check.category !== category || check.status === "info" || check.status === "unknown") continue;
    tally[check.status]++;
    possible += POINTS[check.severity];
    earned += POINTS[check.severity] * (check.status === "pass" ? 1 : check.status === "warn" ? 0.5 : 0);
  }
  return {
    category,
    score: possible === 0 ? null : Math.round((earned / possible) * 100),
    passed: tally.pass, warned: tally.warn, failed: tally.fail,
  };
}

export function overall(checks: Check[], reachable: boolean): Pick<ScanResult, "score" | "trustGrade" | "riskLabel" | "categories"> {
  const categories = CATEGORIES.map((c) => scoreCategory(c, checks));
  const measured = categories.filter((c) => c.score !== null);
  const flagged = checks.some((c) => c.id === "reputation" && c.status === "fail");
  // Without a reachable service, a handful of DNS checks would produce a misleading grade.
  if (measured.length === 0 || (!reachable && !flagged)) {
    return { score: null, trustGrade: "N/A", riskLabel: "Not enough data", categories };
  }
  const weight = measured.reduce((a, c) => a + CATEGORY_WEIGHT[c.category], 0);
  let score = Math.round(measured.reduce((a, c) => a + c.score! * CATEGORY_WEIGHT[c.category], 0) / weight);
  // A site with a critical security failure must not average its way to a good grade.
  if (flagged) score = Math.min(score, 20);
  else if (checks.some((c) => c.category === "security" && c.severity === "critical" && c.status === "fail")) score = Math.min(score, 45);

  const grade: TrustGrade = score >= 95 ? "A+" : score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F";
  const riskLabel = score >= 85 ? "Low Risk" : score >= 70 ? "Moderate Risk" : score >= 40 ? "Elevated Risk" : "High Risk";
  return { score, trustGrade: grade, riskLabel, categories };
}
