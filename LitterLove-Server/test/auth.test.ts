import { expect, test } from "bun:test";
import { createApp } from "../src/app";
import { ApiKeyAuth } from "../src/middleware/auth";
import { createLogger } from "../src/lib/logger";

const key = "server-test-key-01234567890123456789";
const logger = createLogger({ level: "silent" });

test("fails closed without a configured key", () => {
  expect(() => new ApiKeyAuth("")).toThrow();
  expect(() => new ApiKeyAuth("short")).toThrow();
  expect(() => new ApiKeyAuth(` ${key}`)).toThrow();
  expect(() => new ApiKeyAuth("x".repeat(4097))).toThrow();
});

test("all HTTP routes and methods require a key, including unknown routes", async () => {
  const app = createApp({ logger, auth: new ApiKeyAuth(key) });
  for (const method of ["GET", "POST", "OPTIONS"]) {
    for (const path of ["/", "/unknown", "/?apiKey=" + key]) {
      const response = await app.handle(new Request(`http://localhost${path}`, { method }));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, error: { code: "UNAUTHORIZED", message: "Invalid or missing API key" } });
    }
  }
});

test("accepts Bearer or X-API-Key and rejects bad or conflicting credentials", async () => {
  const app = createApp({ logger, auth: new ApiKeyAuth(key) });
  for (const [headers, status] of [
    [{ authorization: `Bearer ${key}` }, 200],
    [{ "x-api-key": key }, 200],
    [{ authorization: "Bearer wrong" }, 401],
    [{ authorization: `Basic ${key}` }, 401],
    [{ authorization: `Bearer ${key}`, "x-api-key": "wrong" }, 401],
  ] as const) {
    expect((await app.handle(new Request("http://localhost/", { headers }))).status).toBe(status);
  }
});
