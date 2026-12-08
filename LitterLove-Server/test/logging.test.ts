import { describe, expect, test } from "bun:test";
import { Writable } from "node:stream";
import { createLogger } from "../src/lib/logger";
import { createApp } from "../src/app";
import { ApiKeyAuth } from "../src/middleware/auth";

function capture() {
  const lines: string[] = [];
  const logger = createLogger({ level: "info" }, new Writable({
    write(chunk, _encoding, done) { lines.push(chunk.toString()); done(); },
  }));
  return { logger, lines };
}

describe("structured logging", () => {
  test("filters levels and redacts credentials", () => {
    const { logger, lines } = capture();
    logger.debug("hidden");
    logger.info({ apiKey: "secret", authorization: "Bearer secret", nested: { apiKey: "secret" } }, "visible");
    expect(lines).toHaveLength(1);
    expect(lines.join("")).not.toContain("secret");
    expect(JSON.parse(lines[0]!).msg).toBe("visible");
  });

  test("logs success, missing routes and errors without queries or headers", async () => {
    const { logger, lines } = capture();
    const key = "logging-test-key-01234567890123456789";
    const app = createApp({ logger, auth: new ApiKeyAuth(key) })
      .get("/failure", () => { throw new Error("private payload"); })
      .get("/explicit-response", () => Response.json({ ok: false }, { status: 400 }));
    for (const [path, status] of [["/", 200], ["/missing", 404], ["/failure", 500], ["/explicit-response", 400]] as const) {
      const response = await app.handle(new Request(`http://localhost${path}?apiKey=query-secret`, {
        headers: { authorization: `Bearer ${key}`, "private-header": "header-secret" },
      }));
      expect(response.status).toBe(status);
      expect(response.headers.get("x-request-id")).toBeTruthy();
      expect(await response.text()).not.toContain("private payload");
    }
    await Bun.sleep(5);
    const requests = lines.map(line => JSON.parse(line)).filter(line => line.msg === "http.request");
    expect(requests.map(line => line.status)).toEqual([200, 404, 500, 400]);
    expect(requests.every(line => line.requestId && line.durationMs >= 0)).toBe(true);
    expect(lines.join("")).not.toMatch(/query-secret|header-secret|private payload/);
    expect(lines.join("")).not.toContain(key);
  });
});
