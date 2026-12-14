#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./analyze.js";
import { parsePatchWithStats } from "./diff.js";
import { toMarkdown, toText } from "./report.js";
import { scoreAudit } from "./score.js";
import { startServer } from "./server.js";
import type { AuditResult, AgentPatch } from "./types.js";

/** Serve mode keeps the process alive; all other modes exit with this code. */
export const SERVE_SENTINEL = -1;

interface Flags {
  patches?: string;
  demo?: string;
  format: "text" | "json" | "markdown";
  out?: string;
  serve: boolean;
  port: number;
  host: string;
  help: boolean;
  version: boolean;
}

const HELP = `MergeParley — coherence audit for parallel AI coding-agent patches

Usage:
  mergeparley [--patches DIR | --demo clean|risky|broken] [--format text|json|markdown] [--out FILE]
  mergeparley serve [--port 7396] [--host 127.0.0.1]

Options:
  --patches DIR   Directory of unified .patch/.diff files, one per agent
  --demo NAME     Use bundled example fleet: clean, risky or broken
  --format FMT    Output format: text (default), json, markdown
  --out FILE      Write report to file instead of stdout
  --port N        HTTP port in serve mode (default 7396, env PORT)
  --host HOST     HTTP bind host (default 127.0.0.1, env HOST)
  --help          Show this help
  --version       Print version

Exit codes: 0 = pass (A/B), 1 = review/fail (C/D/F), 2 = usage error
`;

/** Hand-written parser: flags may appear in any order, including after positionals. */
export function parseFlags(argv: string[]): Flags {
  const flags: Flags = {
    format: "text",
    serve: false,
    port: Number(process.env.PORT) || 7396,
    host: process.env.HOST || "127.0.0.1",
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "serve") {
      flags.serve = true;
    } else if (a === "--help" || a === "-h") {
      flags.help = true;
    } else if (a === "--version" || a === "-v") {
      flags.version = true;
    } else if (a === "--patches" || a === "-p") {
      flags.patches = argv[++i];
    } else if (a === "--demo" || a === "-d") {
      flags.demo = argv[++i];
    } else if (a === "--format" || a === "-f") {
      flags.format = (argv[++i] as Flags["format"]) ?? "text";
    } else if (a === "--out" || a === "-o") {
      flags.out = argv[++i];
    } else if (a === "--port") {
      flags.port = Number(argv[++i]) || flags.port;
    } else if (a === "--host") {
      flags.host = argv[++i] ?? flags.host;
    }
  }
  return flags;
}

function loadPatches(flags: Flags): { patches: AgentPatch[]; caseName: string } | null {
  if (flags.demo) {
    const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "examples", flags.demo);
    if (!fs.existsSync(root)) return null;
    const names = fs.readdirSync(root).filter((n) => /\.(patch|diff|txt)$/i.test(n)).sort();
    return {
      patches: names.map((name) =>
        parsePatchWithStats(fs.readFileSync(path.join(root, name), "utf8"), name.replace(/\.(patch|diff|txt)$/i, "")),
      ),
      caseName: `${flags.demo}-fleet`,
    };
  }
  if (flags.patches) {
    const dir = path.resolve(flags.patches);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
    const names = fs.readdirSync(dir).filter((n) => /\.(patch|diff|txt)$/i.test(n)).sort();
    return {
      patches: names.map((name) =>
        parsePatchWithStats(fs.readFileSync(path.join(dir, name), "utf8"), name.replace(/\.(patch|diff|txt)$/i, "")),
      ),
      caseName: path.basename(dir),
    };
  }
  return null;
}

function render(result: AuditResult, format: Flags["format"]): string {
  if (format === "json") return JSON.stringify(result, null, 2);
  if (format === "markdown") return toMarkdown(result);
  return toText(result);
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const flags = parseFlags(argv);
  if (flags.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (flags.version) {
    process.stdout.write("MergeParley 1.0.0\n");
    return 0;
  }
  if (flags.serve) {
    const server = await startServer(flags.port, flags.host);
    const addr = server.address();
    const actual = typeof addr === "object" && addr ? addr.port : flags.port;
    process.stdout.write(`MergeParley console → http://${flags.host}:${actual}\n`);
    return SERVE_SENTINEL;
  }
  const loaded = loadPatches(flags);
  if (!loaded) {
    process.stderr.write("Error: provide --demo <clean|risky|broken> or --patches <dir>\n" + HELP);
    return 2;
  }
  if (!loaded.patches.length) {
    process.stderr.write("Error: no .patch/.diff files found\n");
    return 2;
  }
  const findings = analyze(loaded.patches);
  const result = scoreAudit(findings, loaded.caseName, loaded.patches.map((p) => p.id), loaded.patches);
  const output = render(result, flags.format);
  if (flags.out) fs.writeFileSync(path.resolve(flags.out), output, "utf8");
  else process.stdout.write(output + "\n");
  return result.verdict === "pass" ? 0 : 1;
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (invokedDirectly) {
  main().then((code) => {
    if (code === SERVE_SENTINEL) return;
    // Flush stdout before exit (Run 35 lesson).
    process.stdout.write("", () => process.exit(code));
  }).catch((err) => {
    process.stderr.write(String(err) + "\n");
    process.exit(2);
  });
}
