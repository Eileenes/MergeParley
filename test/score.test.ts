import { describe, expect, it } from "vitest";
import { gradeOf, scoreAudit, verdictOf } from "../src/score.js";
import { parsePatchWithStats } from "../src/diff.js";
import type { Finding } from "../src/types.js";

function finding(rule: string, severity: Finding["severity"], dimension: Finding["dimension"]): Finding {
  return {
    rule, dimension, severity,
    title: rule, detail: "detail", agents: ["a"], files: ["x"], evidence: "e",
  };
}

describe("scoring", () => {
  it("grades thresholds", () => {
    expect(gradeOf(100)).toBe("A");
    expect(gradeOf(90)).toBe("A");
    expect(gradeOf(89)).toBe("B");
    expect(gradeOf(75)).toBe("B");
    expect(gradeOf(74)).toBe("C");
    expect(gradeOf(60)).toBe("C");
    expect(gradeOf(59)).toBe("D");
    expect(gradeOf(45)).toBe("D");
    expect(gradeOf(44)).toBe("F");
  });

  it("maps grades to verdicts", () => {
    expect(verdictOf("A")).toBe("pass");
    expect(verdictOf("B")).toBe("pass");
    expect(verdictOf("C")).toBe("review");
    expect(verdictOf("D")).toBe("review");
    expect(verdictOf("F")).toBe("fail");
  });

  it("returns a perfect score with no findings", () => {
    const p = parsePatchWithStats("--- a/x.txt\n+++ b/x.txt\n@@ -0,0 +1,1 @@\n+x\n", "a");
    const r = scoreAudit([], "empty", ["a"], [p]);
    expect(r.score).toBe(100);
    expect(r.grade).toBe("A");
    expect(r.verdict).toBe("pass");
    expect(r.dimensions).toHaveLength(5);
  });

  it("applies rule caps", () => {
    const p = parsePatchWithStats("--- a/x.txt\n+++ b/x.txt\n@@ -0,0 +1,1 @@\n+x\n", "a");
    const r = scoreAudit([finding("D101", "error", "duplication")], "cap", ["a"], [p]);
    expect(r.score).toBeLessThanOrEqual(68);
    expect(r.capsApplied.join(" ")).toContain("D101");
  });

  it("applies error count tiers", () => {
    const p = parsePatchWithStats("--- a/x.txt\n+++ b/x.txt\n@@ -0,0 +1,1 @@\n+x\n", "a");
    const fs = Array.from({ length: 9 }, (_, i) => finding(`X${i}`, "error", "hygiene" as const));
    const r = scoreAudit(fs, "tier", ["a"], [p]);
    expect(r.score).toBeLessThanOrEqual(38);
    expect(r.verdict).toBe("fail");
  });

  it("discounts repeated hits of the same rule", () => {
    const p = parsePatchWithStats("--- a/x.txt\n+++ b/x.txt\n@@ -0,0 +1,1 @@\n+x\n", "a");
    const one = scoreAudit([finding("O101", "error", "overlap")], "one", ["a"], [p]);
    const two = scoreAudit([
      finding("O101", "error", "overlap"),
      { ...finding("O101", "error", "overlap"), evidence: "different" },
    ], "two", ["a"], [p]);
    const d1 = one.dimensions.find((d) => d.dimension === "overlap")!.score;
    const d2 = two.dimensions.find((d) => d.dimension === "overlap")!.score;
    expect(d2).toBeLessThan(d1);
    expect(d2).toBeGreaterThan(d1 - 12);
  });
});
