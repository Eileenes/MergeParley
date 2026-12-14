import type {
  AuditResult,
  Dimension,
  DimensionScore,
  Finding,
} from "./types.js";
import { DIMENSIONS, DIMENSION_WEIGHTS } from "./types.js";
import { patchStats } from "./analyze.js";

const SEV_POINTS: Record<Finding["severity"], number> = {
  error: 9,
  warn: 4,
  info: 1,
};

const RULE_CAPS: Record<string, number> = {
  D101: 68,
  D102: 70,
  S101: 62,
  S102: 62,
  S104: 60,
  O101: 70,
  O105: 66,
  P101: 68,
  P102: 68,
  H101: 55,
  H102: 50,
};

function dimensionRaw(findings: Finding[], dim: Dimension): number {
  let raw = 0;
  const seen = new Map<string, number>();
  for (const f of findings) {
    if (f.dimension !== dim) continue;
    const n = seen.get(f.rule) ?? 0;
    seen.set(f.rule, n + 1);
    raw += SEV_POINTS[f.severity] * (n === 0 ? 1 : 0.45);
  }
  return raw;
}

export function gradeOf(score: number): AuditResult["grade"] {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 45) return "D";
  return "F";
}

export function verdictOf(grade: AuditResult["grade"]): AuditResult["verdict"] {
  if (grade === "A" || grade === "B") return "pass";
  if (grade === "C" || grade === "D") return "review";
  return "fail";
}

export function scoreAudit(
  findings: Finding[],
  caseName: string,
  agents: string[],
  patches: Parameters<typeof patchStats>[0],
): AuditResult {
  const scores: DimensionScore[] = DIMENSIONS.map((dimension) => {
    const inDim = findings.filter((f) => f.dimension === dimension);
    const raw = dimensionRaw(findings, dimension);
    return {
      dimension,
      score: Math.round(Math.max(0, 100 - raw * 2.6) * 10) / 10,
      findings: inDim.length,
    };
  });

  let total = DIMENSIONS.reduce(
    (sum, dim) =>
      sum +
      DIMENSION_WEIGHTS[dim] * (scores.find((s) => s.dimension === dim)?.score ?? 100),
    0,
  );

  const capsApplied: string[] = [];
  for (const f of findings) {
    const cap = RULE_CAPS[f.rule];
    if (cap !== undefined && total > cap) {
      total = cap;
      capsApplied.push(`${f.rule}→${cap}`);
    }
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const tiers: Array<[number, number, string]> = [
    [9, 38, "≥9 errors→38"],
    [6, 58, "≥6 errors→58"],
    [4, 72, "≥4 errors→72"],
    [2, 82, "≥2 errors→82"],
  ];
  for (const [threshold, cap, label] of tiers) {
    if (errors >= threshold) {
      if (total > cap) {
        total = cap;
        capsApplied.push(label);
      }
      break;
    }
  }

  total = Math.round(total * 10) / 10;
  const grade = gradeOf(total);
  const stats = patchStats(patches);
  return {
    service: "MergeParley",
    version: "1.0.0",
    caseName,
    score: total,
    grade,
    verdict: verdictOf(grade),
    agents,
    filesTouched: stats.filesTouched,
    addedLines: stats.addedLines,
    deletedLines: stats.deletedLines,
    dimensions: scores,
    findings,
    counts: {
      error: findings.filter((f) => f.severity === "error").length,
      warn: findings.filter((f) => f.severity === "warn").length,
      info: findings.filter((f) => f.severity === "info").length,
    },
    capsApplied,
  };
}
