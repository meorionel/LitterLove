import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseProxyRequest } from "../lib/proxy";
import { POST } from "../app/api/proxy/route";

const input = {
  baseUrl: "http://localhost:3000",
  apiKey: "a".repeat(64),
  path: "/api/samples",
  query: { collector_id: "phone", limit: 500 },
};

describe("read-only backend proxy", () => {
  it("encodes parameters and preserves a deployment base path", () => {
    const request = parseProxyRequest({
      ...input,
      baseUrl: "https://example.com/server",
      query: { collector_id: "a&b", from: 0, limit: 500 },
    });
    assert.equal(
      request.url.toString(),
      "https://example.com/server/api/samples?collector_id=a%26b&from=0&limit=500",
    );
    assert.equal(request.apiKey, "a".repeat(64));
  });
  it("permits single-field queries with source filters and a deployment base path", () => {
    const request = parseProxyRequest({
      ...input,
      baseUrl: "https://example.com/server",
      path: "/api/info/bpm",
      query: { collector_id: "a&b", device_key: "band" },
    });
    assert.equal(
      request.url.toString(),
      "https://example.com/server/api/info/bpm?collector_id=a%26b&device_key=band",
    );
    for (const type of [
      "steps",
      "battery",
      "charging",
      "status",
      "phone_foreground_package",
    ]) {
      assert.equal(
        parseProxyRequest({ ...input, path: `/api/info/${type}`, query: {} })
          .url.pathname,
        `/api/info/${type}`,
      );
    }
  });
  it("permits the collector list without query parameters", () => {
    assert.equal(parseProxyRequest({ ...input, path: "/api/collectors", query: {} }).url.pathname, "/api/collectors");
    assert.throws(() => parseProxyRequest({ ...input, path: "/api/collectors", query: { limit: 1 } }));
  });
  it("rejects pagination and time filters on single-field queries", () => {
    for (const key of ["from", "to", "after", "limit"]) {
      assert.throws(() =>
        parseProxyRequest({
          ...input,
          path: "/api/info/bpm",
          query: { [key]: 1 },
        }),
      );
    }
  });
  it("only permits documented HTTP endpoints and field names", () => {
    for (const path of [
      "https://evil.example",
      "//evil.example",
      "/ws",
      "/api/../secrets",
      "/api/samples?x=y",
      "/api/info/unknown",
      "/api/info/constructor",
      "/api/info/bpm/../../secrets",
      "/api/info/bpm?apiKey=secret",
      "/api/info/%62pm",
    ]) {
      assert.throws(() => parseProxyRequest({ ...input, path }));
    }
  });
  it("rejects malformed bodies and credential injection via query parameters", () => {
    for (const value of [
      null,
      [],
      {},
      { ...input, query: { apiKey: "secret" } },
      { ...input, query: { limit: {} } },
    ]) {
      assert.throws(() => parseProxyRequest(value));
    }
  });
  it("accepts the browser Host when Next uses an internal URL, and rejects other origins", async () => {
    const sameOrigin = await POST(
      new Request("http://localhost:3100/api/proxy", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3100",
          origin: "http://127.0.0.1:3100",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    assert.equal(sameOrigin.status, 400);
    const crossOrigin = await POST(
      new Request("http://localhost:3100/api/proxy", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3100",
          origin: "https://other.example",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    assert.equal(crossOrigin.status, 403);
  });
});
