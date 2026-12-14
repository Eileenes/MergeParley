import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "./analyze.js";
import { parsePatchWithStats } from "./diff.js";
import { scoreAudit } from "./score.js";
import type { AgentPatch, AuditResult } from "./types.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STATIC_DIR = path.resolve(HERE, "..", "static");
const EXAMPLES_DIR = path.resolve(HERE, "..", "examples");

export interface DemoCase {
  name: string;
  dir: string;
}

export const DEMO_CASES: Record<string, DemoCase> = {
  clean: { name: "clean-fleet", dir: path.join(EXAMPLES_DIR, "clean") },
  risky: { name: "risky-fleet", dir: path.join(EXAMPLES_DIR, "risky") },
  broken: { name: "broken-fleet", dir: path.join(EXAMPLES_DIR, "broken") },
};

export function loadDemo(key: string): AuditResult {
  const demo = DEMO_CASES[key] ?? DEMO_CASES.risky!;
  const names = fs.readdirSync(demo.dir).filter((n) => /\.(patch|diff|txt)$/i.test(n)).sort();
  const patches = names.map((name) =>
    parsePatchWithStats(
      fs.readFileSync(path.join(demo.dir, name), "utf8"),
      name.replace(/\.(patch|diff|txt)$/i, ""),
    ),
  );
  return runAudit(patches, demo.name);
}

export function runAudit(patches: AgentPatch[], caseName: string): AuditResult {
  const findings = analyze(patches);
  return scoreAudit(findings, caseName, patches.map((p) => p.id), patches);
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
  });
  res.end(payload);
}

function sendFile(res: http.ServerResponse, name: string, type: string): void {
  const file = path.join(STATIC_DIR, name);
  if (!fs.existsSync(file)) {
    json(res, 404, { error: "not found" });
    return;
  }
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    "content-type": type,
    "content-length": body.length,
  });
  res.end(body);
}

export function createServer(): http.Server {
  return http.createServer((req, res) => {
    const rawUrl = req.url ?? "/";
    let pathname = rawUrl.split("?")[0] ?? "/";
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      json(res, 400, { error: "bad url" });
      return;
    }
    if (pathname.includes("..")) {
      json(res, 400, { error: "path traversal rejected" });
      return;
    }

    if (pathname === "/api/health") {
      if (req.method !== "GET") {
        json(res, 405, { error: "method not allowed" });
        return;
      }
      json(res, 200, { ok: true, service: "MergeParley", version: "1.0.0" });
      return;
    }

    if (pathname === "/api/demo") {
      if (req.method !== "GET") {
        json(res, 405, { error: "method not allowed" });
        return;
      }
      const key = new URL(rawUrl, "http://localhost").searchParams.get("case") ?? "risky";
      if (!DEMO_CASES[key]) {
        json(res, 404, { error: "unknown demo case" });
        return;
      }
      json(res, 200, loadDemo(key));
      return;
    }

    if (pathname === "/api/audit") {
      if (req.method !== "POST") {
        json(res, 405, { error: "method not allowed" });
        return;
      }
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            caseName?: string;
            patches?: Array<{ id: string; raw: string }>;
          };
          if (!Array.isArray(body.patches) || body.patches.length === 0) {
            json(res, 400, { error: "patches must be a non-empty array" });
            return;
          }
          const parsed = body.patches.map((p) =>
            parsePatchWithStats(String(p.raw ?? ""), String(p.id ?? "agent")),
          );
          json(res, 200, runAudit(parsed, body.caseName ?? "uploaded-fleet"));
        } catch {
          json(res, 400, { error: "invalid JSON body" });
        }
      });
      return;
    }

    if (pathname === "/" || pathname === "/index.html") {
      if (req.method !== "GET") {
        json(res, 405, { error: "method not allowed" });
        return;
      }
      sendFile(res, "index.html", "text/html; charset=utf-8");
      return;
    }
    if (pathname === "/app.js" || pathname === "/style.css") {
      if (req.method !== "GET") {
        json(res, 405, { error: "method not allowed" });
        return;
      }
      sendFile(res, pathname.slice(1), pathname.endsWith(".js")
        ? "text/javascript; charset=utf-8"
        : "text/css; charset=utf-8");
      return;
    }
    json(res, 404, { error: "not found" });
  });
}

export function startServer(port: number, host: string): Promise<http.Server> {
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
