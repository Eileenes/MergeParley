import type {
  AgentPatch,
  DiffLine,
  Dimension,
  FilePatch,
  Finding,
  Hunk,
} from "./types.js";

interface LocatedLine {
  patch: AgentPatch;
  file: FilePatch;
  hunk: Hunk;
  line: DiffLine;
}

interface SymbolDecl {
  name: string;
  params: number | null;
  exported: boolean;
  value: string | null;
  line: LocatedLine;
  body: string[];
}

const SECRET_PATTERNS = [
  /AKIA[0-9A-Z]{16}/,
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
];

const TEST_FILE = /(^|[\\/])__tests__[\\/]|\.(test|spec)\.[jt]sx?$|(^|[\\/])test[\\/]|test_.*\.py$|_test\.go$/i;
const GENERATED = /(^|[\\/])dist[\\/]|(^|[\\/])build[\\/]|(^|[\\/])node_modules[\\/]|\.min\.js$|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$/i;
const SOURCE_FILE = /\.(ts|tsx|js|jsx|py|go|rs|java|rb|php|cs|cpp|c|swift)$/i;

function allLines(patches: AgentPatch[]): LocatedLine[] {
  const out: LocatedLine[] = [];
  for (const patch of patches) {
    for (const file of patch.files) {
      for (const hunk of file.hunks) {
        for (const line of hunk.lines) {
          out.push({ patch, file, hunk, line });
        }
      }
    }
  }
  return out;
}

function added(patches: AgentPatch[]): LocatedLine[] {
  return allLines(patches).filter((x) => x.line.kind === "add");
}

function removed(patches: AgentPatch[]): LocatedLine[] {
  return allLines(patches).filter((x) => x.line.kind === "del");
}

function evidence(loc: LocatedLine): string {
  const text = loc.line.text.trim();
  return `${loc.patch.id}:${loc.file.path}:${loc.line.newNo ?? loc.line.oldNo ?? "?"}  ${text.slice(0, 140)}`;
}

function makeFinding(
  rule: string,
  dimension: Dimension,
  severity: Finding["severity"],
  title: string,
  detail: string,
  agents: string[],
  files: string[],
  locs: LocatedLine[],
): Finding {
  return {
    rule,
    dimension,
    severity,
    title,
    detail,
    agents: [...new Set(agents)],
    files: [...new Set(files)],
    evidence: locs.slice(0, 3).map(evidence).join("\n"),
  };
}

const DECL_PATTERNS: Array<{ re: RegExp; paramsIndex: number | null; exported: boolean }> = [
  { re: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/, paramsIndex: 2, exported: false },
  { re: /^\s*export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/, paramsIndex: 2, exported: true },
  { re: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/, paramsIndex: 2, exported: false },
  { re: /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/, paramsIndex: 2, exported: true },
  { re: /^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/, paramsIndex: null, exported: false },
  { re: /^\s*export\s+class\s+([A-Za-z_$][\w$]*)/, paramsIndex: null, exported: true },
  { re: /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, paramsIndex: null, exported: false },
  { re: /^\s*def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/, paramsIndex: 2, exported: true },
  { re: /^\s*class\s+([A-Za-z_]\w*)\s*[(:]/, paramsIndex: null, exported: true },
  { re: /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(([^)]*)\)/, paramsIndex: 2, exported: true },
  { re: /^\s*pub\s+fn\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/, paramsIndex: 2, exported: true },
];

function splitParams(raw: string): number {
  const s = raw.trim();
  if (!s || s === "void") return 0;
  let depth = 0;
  let count = 1;
  for (const ch of s) {
    if ("([{<".includes(ch)) depth++;
    else if (")]}>".includes(ch)) depth--;
    else if (ch === "," && depth === 0) count++;
  }
  return count;
}

function extractDecl(line: string): SymbolDecl | null {
  for (const p of DECL_PATTERNS) {
    const m = p.re.exec(line);
    if (!m) continue;
    return {
      name: m[1]!,
      params: p.paramsIndex === null ? null : splitParams(m[p.paramsIndex]!),
      exported: p.exported || /^\s*export\s/.test(line),
      value: null,
      line: null as unknown as LocatedLine,
      body: [],
    };
  }
  return null;
}

function extractSymbols(patches: AgentPatch[]): { decls: SymbolDecl[]; consts: SymbolDecl[] } {
  const decls: SymbolDecl[] = [];
  const consts: SymbolDecl[] = [];
  for (const loc of added(patches)) {
    const d = extractDecl(loc.line.text);
    if (d) {
      d.line = loc;
      decls.push(d);
      continue;
    }
    const cm = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(.+?);?\s*$/.exec(loc.line.text);
    if (cm && !/[({]/.test(cm[2]!)) {
      consts.push({
        name: cm[1]!,
        params: null,
        exported: /^\s*export\s/.test(loc.line.text),
        value: cm[2]!.replace(/;$/, "").trim(),
        line: loc,
        body: [],
      });
    }
  }
  return { decls, consts };
}

interface ImportRef {
  pkg: string;
  symbols: string[];
  loc: LocatedLine;
}

function extractImports(patches: AgentPatch[]): ImportRef[] {
  const out: ImportRef[] = [];
  for (const loc of added(patches)) {
    const t = loc.line.text.trim();
    let m: RegExpExecArray | null;
    if ((m = /^import\s+(.+?)\s+from\s+["']([^"']+)["']/.exec(t))) {
      const symbols = m[1]!
        .replace(/[{}]/g, " ")
        .split(/[\s,]+/)
        .filter((s) => s && s !== "type" && s !== "as");
      out.push({ pkg: m[2]!, symbols, loc });
    } else if ((m = /^const\s+.+?=\s*require\(["']([^"']+)["']\)/.exec(t))) {
      out.push({ pkg: m[1]!, symbols: [], loc });
    } else if ((m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(t))) {
      out.push({
        pkg: m[1]!,
        symbols: m[2]!.split(/[\s,]+/).filter((s) => s && s !== "as"),
        loc,
      });
    } else if ((m = /^\s*"([^"\s]+)"\s*$/.exec(t)) && loc.file.path === "go.mod") {
      out.push({ pkg: m[1]!, symbols: [], loc });
    }
  }
  return out;
}

function extractVersionPins(patches: AgentPatch[]): Map<string, Array<{ v: string; loc: LocatedLine }>> {
  const map = new Map<string, Array<{ v: string; loc: LocatedLine }>>();
  for (const loc of added(patches)) {
    const t = loc.line.text.trim();
    const json = /^"([^"]+)"\s*:\s*"(\^?~?\d+\.\d+\.\d+[^"]*)"/.exec(t);
    const py = /^([A-Za-z0-9_.-]+)==(\d+\.\d+(?:\.\d+)?)/.exec(t);
    const go = /^([A-Za-z0-9_.\-/]+)\s+(v\d+\.\d+\.\d+)/.exec(t);
    const m = json ?? py ?? go;
    if (!m) continue;
    const name = m[1]!.toLowerCase();
    const v = m[2]!;
    const list = map.get(name) ?? [];
    list.push({ v, loc });
    map.set(name, list);
  }
  return map;
}

function callArgs(line: string, name: string): number | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|[^\\w$])${escaped}\\s*\\(`);
  const m = re.exec(line);
  if (!m) return null;
  const start = (m.index ?? 0) + m[0].length;
  let depth = 1;
  let args = line[start] === ")" ? 0 : 1;
  for (let i = start; i < line.length && depth > 0; i++) {
    const ch = line[i]!;
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === "," && depth === 1) args++;
  }
  return args;
}

function tokenize(body: string[]): string[] {
  return body
    .join("\n")
    .replace(/\/\/.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/#.*$/gm, "")
    .replace(/["'`][^"'`]*["'`]/g, '""')
    .replace(/\b(?:const|let|var|return|if|else|for|while|async|await|new|export|function|def|fn)\b/g, "")
    .replace(/[^\w$]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function shingles(tokens: string[], n = 4): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= tokens.length; i++) {
    out.add(tokens.slice(i, i + n).join(" "));
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const x of a) if (b.has(x)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

function bodyAfter(declLoc: LocatedLine, allAdds: LocatedLine[]): string[] {
  const idx = allAdds.indexOf(declLoc);
  const lines: string[] = [];
  for (let i = idx + 1; i < Math.min(allAdds.length, idx + 16); i++) {
    const next = allAdds[i]!;
    if (next.patch !== declLoc.patch || next.file.path !== declLoc.file.path) break;
    const text = next.line.text;
    if (text.trim() === "" || /^[}\])]/.test(text.trim())) break;
    if (extractDecl(text)) break;
    lines.push(text.replace(/\b[A-Za-z_$][\w$]*(?=\s*\()/, "FN"));
  }
  return lines;
}

/** Run all deterministic rules over a set of agent patches. */
export function analyze(patches: AgentPatch[]): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const push = (f: Finding) => {
    const key = [f.rule, f.agents.join("+"), f.files.join("+"), f.evidence].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(f);
  };
  const adds = added(patches);
  const dels = removed(patches);
  const { decls, consts } = extractSymbols(patches);
  const imports = extractImports(patches);

  // ---------- overlap ----------
  const byFile = new Map<string, LocatedLine[]>();
  for (const loc of adds) {
    const list = byFile.get(loc.file.path) ?? [];
    list.push(loc);
    byFile.set(loc.file.path, list);
  }

  for (const [file, locs] of byFile) {
    const byAgent = new Map<string, LocatedLine[]>();
    for (const l of locs) {
      const list = byAgent.get(l.patch.id) ?? [];
      list.push(l);
      byAgent.set(l.patch.id, list);
    }
    const ids = [...byAgent.keys()];

    // O101: overlapping added line ranges across agents
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = byAgent.get(ids[i]!)!;
        const b = byAgent.get(ids[j]!)!;
        const pairs: LocatedLine[] = [];
        for (const x of a) {
          for (const y of b) {
            if (x.line.newNo !== null && x.line.newNo === y.line.newNo) {
              pairs.push(x, y);
            }
          }
        }
        if (pairs.length >= 2) {
          push(makeFinding(
            "O101", "overlap", "error",
            "Added lines collide at identical positions",
            `Both agents add lines at the same new-file line numbers in ${file}. Git will report a textual conflict; a human must reconcile intent.`,
            [ids[i]!, ids[j]!], [file], pairs,
          ));
        }
      }
    }

    // O102: same named hunk (function) edited by multiple agents
    const byHeader = new Map<string, Map<string, LocatedLine[]>>();
    for (const l of locs) {
      const key = l.hunk.header.trim();
      if (!key || /^@@/.test(key)) continue;
      const agents = byHeader.get(key) ?? new Map<string, LocatedLine[]>();
      const list = agents.get(l.patch.id) ?? [];
      list.push(l);
      agents.set(l.patch.id, list);
      byHeader.set(key, agents);
    }
    for (const [header, agents] of byHeader) {
      const ids2 = [...agents.keys()];
      if (ids2.length < 2) continue;
      const qualifying = ids2.filter((id) => (agents.get(id) ?? []).length >= 3);
      if (qualifying.length < 2) continue;
      const exemplars = qualifying.flatMap((id) => (agents.get(id) ?? []).slice(0, 2));
      push(makeFinding(
        "O102", "overlap", "warn",
        "Two agents edited the same function",
        `Hunk context "${header.slice(0, 70)}" in ${file} was modified by ${qualifying.length} agents. Even non-overlapping lines can break intent.`,
        qualifying, [file], exemplars,
      ));
    }

    // O104: contention hotspot
    if (ids.length >= 3) {
      push(makeFinding(
        "O104", "overlap", "warn",
        "File is a contention hotspot",
        `${ids.length} agents modify ${file} in the same batch. Sequence the merges and re-run the audit after each.`,
        ids, [file], locs.slice(0, 3),
      ));
    }
  }

  // O105: same new file created by two agents
  const newFiles = new Map<string, LocatedLine[]>();
  for (const p of patches) {
    for (const f of p.files) {
      if (!f.newFile) continue;
      const list = newFiles.get(f.path) ?? [];
      list.push(...f.hunks.flatMap((h) => h.lines.filter((l) => l.kind === "add")).map((line) => ({
        patch: p, file: f, hunk: f.hunks[0]!, line,
      })));
      newFiles.set(f.path, list);
    }
  }
  for (const [file, locs] of newFiles) {
    const ids = [...new Set(locs.map((l) => l.patch.id))];
    if (ids.length >= 2) {
      push(makeFinding(
        "O105", "overlap", "error",
        "Same file created by multiple agents",
        `${file} is created by ${ids.join(", ")}. One version will be silently discarded at merge time.`,
        ids, [file], locs.slice(0, 3),
      ));
    }
  }

  // ---------- duplication ----------
  // D101: same exported symbol added by multiple agents
  const declByName = new Map<string, SymbolDecl[]>();
  for (const d of decls) {
    const list = declByName.get(d.name) ?? [];
    list.push(d);
    declByName.set(d.name, list);
  }
  for (const [name, list] of declByName) {
    const ids = [...new Set(list.map((d) => d.line.patch.id))];
    if (ids.length < 2) continue;
    const exported = list.filter((d) => d.exported);
    if (exported.length < 2) continue;
    push(makeFinding(
      "D101", "duplication", "error",
      `Duplicate exported symbol "${name}"`,
      `${ids.join(", ")} each add an exported ${name}. The later merge shadows one implementation without a compile error in dynamic languages.`,
      ids, list.map((d) => d.line.file.path), list.map((d) => d.line),
    ));
  }

  // D102: near-identical function bodies
  const prepared = decls
    .filter((d) => d.params !== null)
    .map((d) => ({ d, body: bodyAfter(d.line, adds) }))
    .filter((x) => tokenize(x.body).length >= 8)
    .map((x) => ({ ...x, sh: shingles(tokenize(x.body)) }));
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i]!;
      const b = prepared[j]!;
      if (a.d.line.patch.id === b.d.line.patch.id) continue;
      const sim = jaccard(a.sh, b.sh);
      if (sim < 0.72) continue;
      push(makeFinding(
        "D102", "duplication", "error",
        "Parallel agents reimplemented the same logic",
        `${a.d.name} (${a.d.line.patch.id}) and ${b.d.name} (${b.d.line.patch.id}) share ${(sim * 100).toFixed(0)}% of 4-token shingles. One implementation is redundant work.`,
        [a.d.line.patch.id, b.d.line.patch.id],
        [a.d.line.file.path, b.d.line.file.path],
        [a.d.line, b.d.line],
      ));
    }
  }

  // D104: large additive patch touching a directory someone else touched
  const dirs = new Map<string, Set<string>>();
  for (const p of patches) {
    for (const f of p.files) {
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ".";
      const set = dirs.get(dir) ?? new Set<string>();
      set.add(p.id);
      dirs.set(dir, set);
    }
  }
  for (const p of patches) {
    let nAdd = 0;
    for (const f of p.files) for (const h of f.hunks) for (const l of h.lines) if (l.kind === "add") nAdd++;
    if (nAdd <= 400) continue;
    const contested = [...dirs.entries()].some(([dir, set]) => set.size >= 2 && p.files.some((f) => f.path.startsWith(dir === "." ? "" : dir + "/")));
    if (!contested) continue;
    push(makeFinding(
      "D104", "duplication", "warn",
      "Large additive patch in contested area",
      `${p.id} adds ${nAdd} lines while another agent works in the same directory. Prefer the smaller surface: reuse existing helpers before adding new ones.`,
      [p.id], p.files.map((f) => f.path),
      adds.filter((l) => l.patch.id === p.id).slice(0, 2),
    ));
  }

  // ---------- signature ----------
  const removedDecls = dels
    .map((loc) => ({ decl: extractDecl(loc.line.text), loc }))
    .filter((x): x is { decl: SymbolDecl; loc: LocatedLine } => x.decl !== null);
  const addedDeclNames = new Set(decls.map((d) => d.name));

  for (const rd of removedDecls) {
    const name = rd.decl.name;
    if (rd.decl.params === null) continue;

    // S101: signature changed in one agent, old-arity call added by another
    const newDecl = decls.find((d) => d.name === name && d.params !== null && d.params !== rd.decl.params);
    if (newDecl) {
      const callers = adds.filter(
        (l) => l.patch.id !== newDecl.line.patch.id && callArgs(l.line.text, name) === rd.decl.params,
      );
      if (callers.length) {
        push(makeFinding(
          "S101", "signature", "error",
          `Call to "${name}" uses the old arity`,
          `${newDecl.line.patch.id} changed ${name} to ${newDecl.params} parameters while ${[...new Set(callers.map((c) => c.patch.id))].join(", ")} adds a call with ${rd.decl.params} arguments. The merge survives only if the old declaration remains.`,
          [rd.loc.patch.id, newDecl.line.patch.id, ...callers.map((c) => c.patch.id)],
          [rd.loc.file.path, newDecl.line.file.path, ...callers.map((c) => c.file.path)],
          [rd.loc, newDecl.line, ...callers.slice(0, 2)],
        ));
      }
    }

    // S102: symbol removed by one agent but referenced by another
    if (addedDeclNames.has(name)) continue;
    const refs = adds.filter((l) => {
      if (l.patch.id === rd.loc.patch.id) return false;
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?:^|[^\\w$])${esc}\\s*\\(`).test(l.line.text);
    });
    if (refs.length) {
      push(makeFinding(
        "S102", "signature", "error",
        `Removed symbol "${name}" is still called`,
        `${rd.loc.patch.id} removes ${name}; ${[...new Set(refs.map((r) => r.patch.id))].join(", ")} adds call sites. Merge leaves dangling references.`,
        [rd.loc.patch.id, ...refs.map((r) => r.patch.id)],
        [rd.loc.file.path, ...refs.map((r) => r.file.path)],
        [rd.loc, ...refs.slice(0, 2)],
      ));
    }
  }

  // S104: conflicting constant values
  const constByName = new Map<string, SymbolDecl[]>();
  for (const c of consts) {
    const list = constByName.get(c.name) ?? [];
    list.push(c);
    constByName.set(c.name, list);
  }
  for (const [name, list] of constByName) {
    const ids = [...new Set(list.map((c) => c.line.patch.id))];
    if (ids.length < 2) continue;
    const values = [...new Set(list.map((c) => c.value))];
    if (values.length < 2) continue;
    push(makeFinding(
      "S104", "signature", "error",
      `Conflicting value for constant "${name}"`,
      `${name} is defined as ${values.map((v) => `\`${v}\``).join(" vs ")} by different agents. Whichever lands last silently changes behaviour.`,
      ids, list.map((c) => c.line.file.path), list.map((c) => c.line),
    ));
  }

  // ---------- dependency ----------
  const pins = extractVersionPins(patches);
  for (const [name, list] of pins) {
    const versions = [...new Set(list.map((x) => x.v))];
    if (versions.length < 2) continue;
    const ids = [...new Set(list.map((x) => x.loc.patch.id))];
    if (ids.length < 2) continue;
    push(makeFinding(
      "P101", "dependency", "error",
      `Conflicting version pins for ${name}`,
      `${name} is pinned to ${versions.join(" and ")} by different agents. A single lockfile cannot satisfy both.`,
      ids, list.map((x) => x.loc.file.path), list.map((x) => x.loc),
    ));
  }

  // P102: one agent removes a dependency another imports
  for (const imp of imports) {
    const root = imp.pkg.startsWith("@") ? imp.pkg.split("/").slice(0, 2).join("/") : imp.pkg.split("/")[0]!;
    const removals = dels.filter((d) => {
      const t = d.line.text.trim();
      return (
        t === `"${root}"` ||
        new RegExp(`^"${root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*:`).test(t) ||
        t.includes(`${root}==`) ||
        t.startsWith(`${root} v`)
      );
    });
    if (!removals.length) continue;
    push(makeFinding(
      "P102", "dependency", "error",
      `Removed dependency is still imported: ${root}`,
      `${[...new Set(removals.map((r) => r.patch.id))].join(", ")} removes ${root} while ${imp.loc.patch.id} adds an import for it.`,
      [...removals.map((r) => r.patch.id), imp.loc.patch.id],
      [...removals.map((r) => r.file.path), imp.loc.file.path],
      [...removals.slice(0, 2), imp.loc],
    ));
  }

  // P103: multiple agents edit lockfiles
  const lockLocs = added(patches).filter((l) => GENERATED.test(l.file.path) && /lock/.test(l.file.path));
  const lockAgents = [...new Set(lockLocs.map((l) => l.patch.id))];
  if (lockAgents.length >= 2) {
    push(makeFinding(
      "P103", "dependency", "warn",
      "Multiple agents rewrote the lockfile",
      `${lockAgents.join(", ")} all modify dependency lockfiles. Regenerate once from the merged manifest instead of merging these edits.`,
      lockAgents, [...new Set(lockLocs.map((l) => l.file.path))], lockLocs.slice(0, 3),
    ));
  }

  // ---------- hygiene ----------
  const mergeMarkers = adds.filter((l) => /^\s*(<<<<<<<|=======|>>>>>>>)/.test(l.line.text));
  if (mergeMarkers.length) {
    push(makeFinding(
      "H101", "hygiene", "error",
      "Unresolved merge markers in patch",
      "A patch contains conflict markers. It was generated from an unresolved tree and must not be merged.",
      [...new Set(mergeMarkers.map((l) => l.patch.id))],
      [...new Set(mergeMarkers.map((l) => l.file.path))], mergeMarkers,
    ));
  }

  const secrets = adds.filter((l) => SECRET_PATTERNS.some((re) => re.test(l.line.text)));
  if (secrets.length) {
    push(makeFinding(
      "H102", "hygiene", "error",
      "Credential-like string added",
      "Added lines contain a credential-shaped token. Rotate it before merging and move it to a secret store.",
      [...new Set(secrets.map((l) => l.patch.id))],
      [...new Set(secrets.map((l) => l.file.path))], secrets,
    ));
  }

  const absPaths = adds.filter((l) => /["'][/\\]Users[/\\]|["'][/\\]home[/\\][\w-]+[/\\]|["']C:\\\\/.test(l.line.text));
  if (absPaths.length) {
    push(makeFinding(
      "H103", "hygiene", "warn",
      "Absolute developer path added",
      "A hardcoded absolute path leaked into the patch. It will break on every other machine.",
      [...new Set(absPaths.map((l) => l.patch.id))],
      [...new Set(absPaths.map((l) => l.file.path))], absPaths.slice(0, 3),
    ));
  }

  const testFiles = new Set([...adds.map((l) => l.file.path), ...patches.flatMap((p) => p.files.map((f) => f.path))].filter((p) => TEST_FILE.test(p)));
  for (const p of patches) {
    const sourceFiles = p.files.filter((f) => SOURCE_FILE.test(f.path) && !TEST_FILE.test(f.path));
    if (!sourceFiles.length) continue;
    const covered = sourceFiles.some((f) => {
      const base = f.path.split("/").pop()!.replace(/\.[^.]+$/, "");
      return [...testFiles].some((t) => t.includes(base));
    });
    if (!covered) {
      push(makeFinding(
        "H105", "hygiene", "warn",
        `${p.id} changes source without a test`,
        "No patch in this batch adds a test covering the source files touched by this agent.",
        [p.id], sourceFiles.map((f) => f.path),
        adds.filter((l) => l.patch.id === p.id).slice(0, 2),
      ));
    }
  }

  const generated = adds.filter((l) => GENERATED.test(l.file.path));
  if (generated.length) {
    push(makeFinding(
      "H106", "hygiene", "warn",
      "Generated artifacts in patch",
      "Build output or lockfiles were committed as source changes. Regenerate after merge instead.",
      [...new Set(generated.map((l) => l.patch.id))],
      [...new Set(generated.map((l) => l.file.path))], generated.slice(0, 3),
    ));
  }

  return findings;
}

/** Basic stats used by the report. */
export function patchStats(patches: AgentPatch[]) {
  const files = new Set<string>();
  let addedLines = 0;
  let deletedLines = 0;
  for (const p of patches) {
    for (const f of p.files) files.add(f.path);
    for (const l of added(patches)) void l;
  }
  for (const loc of allLines(patches)) {
    if (loc.line.kind === "add") addedLines++;
    else if (loc.line.kind === "del") deletedLines++;
  }
  return { filesTouched: files.size, addedLines, deletedLines };
}
