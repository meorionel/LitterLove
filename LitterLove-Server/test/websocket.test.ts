import { expect, test } from "bun:test";
import { startServer } from "../src/server";
import { createLogger } from "../src/lib/logger";
import { batch, sample } from "./fixtures";

test("native WebSocket authenticates, validates, persists, acknowledges and logs uploads", async () => {
  const lines: string[] = [];
  const server = startServer({ databasePath: ":memory:", hostname: "127.0.0.1", port: 0,
    logger: createLogger({}, { write: line => { lines.push(line); } }) });
  const url = `http://127.0.0.1:${server.port}`;
  let ws: WebSocket | undefined;
  try {
    expect((await fetch(url + "/ws")).status).toBe(401);
    expect((await fetch(url + "/ws", { headers: { "x-api-key": "wrong" } })).status).toBe(401);
    expect((await fetch(url + "/ws", { headers: { "x-api-key": server.createdApiKey! } })).status).toBe(426);
    const NativeWebSocket = WebSocket as unknown as { new(url: string, options: Bun.WebSocketOptions): WebSocket };
    ws = new NativeWebSocket(url.replace("http:", "ws:") + "/ws", { headers: { "x-api-key": server.createdApiKey!, "x-collector-id": "phone-a" } });
    await new Promise<void>((resolve, reject) => { ws!.onopen = () => resolve(); ws!.onerror = reject; });
    const identified = await fetch(url + "/api/collectors", { headers: { "x-api-key": server.createdApiKey! } });
    expect(await identified.json()).toMatchObject({ ok: true, data: { items: [{ collector_id: "phone-a", connected: true }] } });
    const send = (value: string) => new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("No WebSocket acknowledgement")), 2000);
      ws!.onmessage = event => { clearTimeout(timer); resolve(JSON.parse(String(event.data))); };
      ws!.send(value);
    });
    expect(await send("{" )).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    expect(await send(JSON.stringify({ ...batch, samples: [{ ...sample, battery: 101 }] })))
      .toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    expect(await send(JSON.stringify(batch))).toMatchObject({ ok: true, data: { samples: { inserted: 1 } } });
    const connected = await fetch(url + "/api/collectors", { headers: { "x-api-key": server.createdApiKey! } });
    expect(await connected.json()).toMatchObject({ ok: true, data: { items: [{ collector_id: "phone-a", connected: true }] } });
    expect(await send(JSON.stringify(batch))).toMatchObject({ ok: true, data: { samples: { duplicates: 1 } } });
    const response = await fetch(url + "/api/samples?collector_id=phone-a", { headers: { "x-api-key": server.createdApiKey! } });
    expect(await response.json()).toMatchObject({ ok: true, data: { items: [sample] } });
    const uploads = lines.map(line => JSON.parse(line)).filter(line => line.msg === "data.received");
    expect(uploads).toHaveLength(2);
    expect(uploads[0]).toMatchObject({ collector_id: "phone-a", samples: [sample], sleep_reports: [{ device_key: "band-a" }] });
    expect(lines.join("")).not.toContain(server.createdApiKey!);
  } finally { ws?.close(); await server.close(); }
});
