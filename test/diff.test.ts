import { describe, expect, it } from "vitest";
import { parsePatch, parsePatchWithStats } from "../src/diff.js";

const GIT_PATCH = `diff --git a/src/a.ts b/src/a.ts
index 1234567..89abcde 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -10,2 +10,3 @@ function alpha() {
 context line
-old line
+new line one
+new line two
`;

describe("unified diff parser", () => {
  it("parses git headers, file paths and hunk context", () => {
    const p = parsePatch(GIT_PATCH, "agent-a");
    expect(p.id).toBe("agent-a");
    expect(p.files).toHaveLength(1);
    expect(p.files[0]!.path).toBe("src/a.ts");
    expect(p.files[0]!.hunks[0]!.header).toBe("function alpha() {");
  });

  it("numbers added and removed lines separately", () => {
    const p = parsePatch(GIT_PATCH, "a");
    const lines = p.files[0]!.hunks[0]!.lines;
    expect(lines.map((l) => [l.kind, l.oldNo, l.newNo])).toEqual([
      ["ctx", 10, 10],
      ["del", 11, null],
      ["add", null, 11],
      ["add", null, 12],
    ]);
  });

  it("detects new and deleted files", () => {
    const created = parsePatch("--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1,1 @@\n+x\n", "a");
    expect(created.files[0]!.newFile).toBe(true);
    const deleted = parsePatch("--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n", "b");
    expect(deleted.files[0]!.deletedFile).toBe(true);
  });

  it("parses diffs without a git header", () => {
    const p = parsePatch("--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@\n-old\n+new\n", "py");
    expect(p.files[0]!.path).toBe("x.py");
    expect(p.files[0]!.hunks[0]!.lines).toHaveLength(2);
  });

  it("counts added and deleted lines", () => {
    const s = parsePatchWithStats(GIT_PATCH, "a");
    expect(s.addedLines).toBe(2);
    expect(s.deletedLines).toBe(1);
  });

  it("ignores no-newline markers and empty patches", () => {
    const p = parsePatch("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n+x\n\\ No newline at end of file\n", "a");
    expect(p.files[0]!.hunks[0]!.lines).toHaveLength(1);
    expect(parsePatch("", "empty").files).toHaveLength(0);
  });
});
