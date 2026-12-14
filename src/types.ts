export type Severity = "error" | "warn" | "info";

export type Dimension =
  | "overlap"
  | "duplication"
  | "signature"
  | "dependency"
  | "hygiene";

export interface Finding {
  rule: string;
  dimension: Dimension;
  severity: Severity;
  title: string;
  detail: string;
  agents: string[];
  files: string[];
  evidence: string;
}

export interface DiffLine {
  kind: "add" | "del" | "ctx";
  oldNo: number | null;
  newNo: number | null;
  text: string;
}

export interface Hunk {
  oldStart: number;
  oldLen: number;
  newStart: number;
  newLen: number;
  header: string;
  lines: DiffLine[];
}

export interface FilePatch {
  path: string;
  oldPath: string | null;
  newPath: string | null;
  newFile: boolean;
  deletedFile: boolean;
  hunks: Hunk[];
}

export interface AgentPatch {
  id: string;
  files: FilePatch[];
  raw: string;
}

export interface DimensionScore {
  dimension: Dimension;
  score: number;
  findings: number;
}

export interface AuditResult {
  service: "MergeParley";
  version: string;
  caseName: string;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  verdict: "pass" | "review" | "fail";
  agents: string[];
  filesTouched: number;
  addedLines: number;
  deletedLines: number;
  dimensions: DimensionScore[];
  findings: Finding[];
  counts: { error: number; warn: number; info: number };
  capsApplied: string[];
}

export const DIMENSIONS: Dimension[] = [
  "overlap",
  "duplication",
  "signature",
  "dependency",
  "hygiene",
];

export const DIMENSION_WEIGHTS: Record<Dimension, number> = {
  overlap: 0.26,
  duplication: 0.24,
  signature: 0.2,
  dependency: 0.16,
  hygiene: 0.14,
};

export const DIMENSION_LABELS: Record<Dimension, string> = {
  overlap: "Overlap / 改动重叠",
  duplication: "Duplication / 重复劳动",
  signature: "Signature / 契约断裂",
  dependency: "Dependency / 依赖冲突",
  hygiene: "Hygiene / 补丁卫生",
};
