import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

let server: http.Server;
let base = "";

function request(method: string, pathname: string, body?: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(base + pathname, { method, headers: body ? { "content-type": "application/json" } : {} }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

beforeAll(async () => {
  server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("HTTP API", () => {
  it("serves health check", async () => {
    const res = await request("GET", "/api/health");
    expect(res.status).toBe(200);
    expect(JSON.parse(res.text)).toMatchObject({ ok: true, service: "MergeParley" });
  });

  it("serves all three demo cases with distinct scores", async () => {
    const clean = JSON.parse((await request("GET", "/api/demo?case=clean")).text);
    const risky = JSON.parse((await request("GET", "/api/demo?case=risky")).text);
    const broken = JSON.parse((await request("GET", "/api/demo?case=broken")).text);
    expect([clean.score, risky.score, broken.score]).toEqual([100, 62, 38]);
    expect([clean.grade, risky.grade, broken.grade]).toEqual(["A", "C", "F"]);
  });

  it("rejects unknown demo cases", async () => {
    expect((await request("GET", "/api/demo?case=nope")).status).toBe(404);
  });

  it("audits submitted patches", async () => {
    const raw = "--- a/x.txt\n+++ b/x.txt\n@@ -0,0 +1,1 @@\n+x\n";
    const res = await request("POST", "/api/audit", {
      caseName: "unit", patches: [{ id: "agent-a", raw }, { id: "agent-b", raw }],
    });
    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.agents).toEqual(["agent-a", "agent-b"]);
    expect(body.findings.some((f: { rule: string }) => f.rule === "O101")).toBe(true);
  });

  it("rejects invalid audit bodies", async () => {
    expect((await request("POST", "/api/audit", { patches: [] })).status).toBe(400);
  });

  it("serves the console and its assets", async () => {
    expect((await request("GET", "/")).status).toBe(200);
    expect((await request("GET", "/app.js")).status).toBe(200);
    expect((await request("GET", "/style.css")).status).toBe(200);
  });

  it("returns 404 and 405 correctly", async () => {
    expect((await request("GET", "/api/missing")).status).toBe(404);
    expect((await request("POST", "/api/health")).status).toBe(405);
    expect((await request("GET", "/api/audit")).status).toBe(405);
  });

  it("rejects path traversal", async () => {
    expect((await request("GET", "/..%2f..%2fetc/passwd")).status).toBe(400);
  });
});
