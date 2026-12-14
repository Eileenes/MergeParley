import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyze } from "../src/analyze.js";
import { parsePatchWithStats } from "../src/diff.js";
import { scoreAudit } from "../src/score.js";
import type { AgentPatch } from "../src/types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadCase(name: string): AgentPatch[] {
  const dir = path.join(ROOT, "examples", name);
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith(".patch"))
    .sort()
    .map((f) => parsePatchWithStats(fs.readFileSync(path.join(dir, f), "utf8"), f.replace(".patch", "")));
}

function audited(name: string) {
  const patches = loadCase(name);
  return scoreAudit(analyze(patches), name, patches.map((p) => p.id), patches);
}

describe("rule engine", () => {
  it("reports zero findings on the clean fleet", () => {
    expect(audited("clean").findings).toHaveLength(0);
    expect(audited("clean").score).toBe(100);
  });

  it("detects the arity break in the risky fleet", () => {
    const rules = audited("risky").findings.map((f) => f.rule);
    expect(rules).toContain("S101");
  });

  it("detects duplicate exported symbols and version conflicts in risky", () => {
    const rules = audited("risky").findings.map((f) => f.rule);
    expect(rules).toContain("D101");
    expect(rules).toContain("P101");
  });

  it("detects duplicate file creation and signature removal in broken", () => {
    const rules = audited("broken").findings.map((f) => f.rule);
    expect(rules).toContain("O105");
    expect(rules).toContain("S102");
  });

  it("detects merge markers and credentials in broken", () => {
    const rules = audited("broken").findings.map((f) => f.rule);
    expect(rules).toContain("H101");
    expect(rules).toContain("H102");
  });

  it("detects overlapping added line numbers", () => {
    const a = parsePatchWithStats("--- a/x.ts\n+++ b/x.ts\n@@ -0,0 +1,2 @@\n+one\n+two\n", "a");
    const b = parsePatchWithStats("--- a/x.ts\n+++ b/x.ts\n@@ -0,0 +1,2 @@\n+three\n+four\n", "b");
    expect(analyze([a, b]).some((f) => f.rule === "O101")).toBe(true);
  });

  it("detects conflicting constant values", () => {
    const a = parsePatchWithStats("--- a/c.ts\n+++ b/c.ts\n@@ -0,0 +1,1 @@\n+export const LIMIT = 3;\n", "a");
    const b = parsePatchWithStats("--- a/d.ts\n+++ b/d.ts\n@@ -0,0 +1,1 @@\n+export const LIMIT = 9;\n", "b");
    expect(analyze([a, b]).some((f) => f.rule === "S104")).toBe(true);
  });

  it("detects absolute developer paths", () => {
    const p = parsePatchWithStats('--- a/x.ts\n+++ b/x.ts\n@@ -0,0 +1,1 @@\n+const root = "/Users/me/project";\n', "a");
    expect(analyze([p]).some((f) => f.rule === "H103")).toBe(true);
  });

  it("does not flag unrelated patches sharing only a filename word", () => {
    const a = parsePatchWithStats("--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1,3 @@\n+export function alpha(x: number) {\n+  return x + 1;\n+}\n", "a");
    const b = parsePatchWithStats("--- a/b.txt\n+++ b/b.txt\n@@ -0,0 +1,3 @@\n+export function beta(s: string) {\n+  return s.trim();\n+}\n", "b");
    expect(analyze([a, b])).toHaveLength(0);
  });

  it("produces evidence with agent attribution", () => {
    const f = audited("risky").findings.find((x) => x.rule === "S101")!;
    expect(f.agents.length).toBeGreaterThanOrEqual(2);
    expect(f.evidence).toContain("agent-");
    expect(f.detail.length).toBeGreaterThan(20);
  });
});
