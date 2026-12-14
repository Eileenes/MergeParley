import { describe, expect, it } from "vitest";
import { parseFlags } from "../src/cli.js";

describe("CLI flag parser", () => {
  it("parses flags in any order, including after positionals", () => {
    const f = parseFlags(["--demo", "risky", "serve", "--port", "8123", "--format", "json"]);
    expect(f.demo).toBe("risky");
    expect(f.serve).toBe(true);
    expect(f.port).toBe(8123);
    expect(f.format).toBe("json");
  });

  it("defaults to text format and local bind", () => {
    const f = parseFlags([]);
    expect(f.format).toBe("text");
    expect(f.host).toBe("127.0.0.1");
    expect(f.help).toBe(false);
  });

  it("supports short flags", () => {
    const f = parseFlags(["-d", "clean", "-f", "markdown", "-o", "out.md", "-p", "./p", "-v"]);
    expect(f.demo).toBe("clean");
    expect(f.format).toBe("markdown");
    expect(f.out).toBe("out.md");
    expect(f.patches).toBe("./p");
    expect(f.version).toBe(true);
  });
});
