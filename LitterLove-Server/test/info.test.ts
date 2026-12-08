import { expect, test } from "bun:test";
import { createApp } from "../src/app";
import { DataController } from "../src/controllers/data";
import { createLogger } from "../src/lib/logger";
import { ApiKeyAuth } from "../src/middleware/auth";
import { openDatabase } from "../src/models/database";
import { DataModel } from "../src/models/data";
import { apiKey, batch, sample } from "./fixtures";

test("info returns only the requested field from the latest matching sample, including null and zero", async () => {
  const db = openDatabase(":memory:");
  try {
    const controller = new DataController(new DataModel(db));
    const app = createApp({ controller, auth: new ApiKeyAuth(apiKey), logger: createLogger({ level: "silent" }) });
    const get = (path: string) => app.handle(new Request(`http://localhost/api/info/${path}`, { headers: { "x-api-key": apiKey } }));
    expect(await (await get("bpm")).json()).toEqual({ ok: true, data: null });
    controller.upload(batch);
    const latest = { ...sample, bucket: sample.bucket + 60000, captured_at: sample.bucket + 80000, bpm: null, steps: 0, device_key: "band-b" };
    controller.upload({ ...batch, collector_id: "phone-b", samples: [latest] });
    // An older backfill arrives last; arrival order must not determine the latest reading.
    controller.upload({ ...batch, collector_id: "backfill" });
    for (const [path, type, value, collector_id, row] of [
      ["bpm", "bpm", null, "phone-b", latest],
      ["steps", "steps", 0, "phone-b", latest],
      ["charging", "charging", 0, "phone-b", latest],
      ["status", "status", "ok", "phone-b", latest],
      ["bpm?collector_id=phone-a", "bpm", 72, "phone-a", sample],
      ["battery?collector_id=phone-a&device_key=band-a", "battery", 80, "phone-a", sample],
      ["bpm?device_key=band-b", "bpm", null, "phone-b", latest],
    ] as const) {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, data: {
        type, value, collector_id, device_key: row.device_key, bucket: row.bucket, captured_at: row.captured_at,
      } });
    }
    expect(await (await get("bpm?collector_id=missing")).json()).toEqual({ ok: true, data: null });
    expect(await (await get("bpm?collector_id=phone-a&device_key=band-b")).json()).toEqual({ ok: true, data: null });
  } finally { db.close(); }
});

test("info validates types and filters and requires authentication", async () => {
  const db = openDatabase(":memory:");
  try {
    const app = createApp({ controller: new DataController(new DataModel(db)), auth: new ApiKeyAuth(apiKey), logger: createLogger({ level: "silent" }) });
    for (const path of ["unknown", "constructor", "__proto__", "bpm%20FROM%20samples", "bpm?collector_id=", "bpm?device_key=" + "x".repeat(257), "bpm?limit=1"]) {
      const response = await app.handle(new Request(`http://localhost/api/info/${path}`, { headers: { "x-api-key": apiKey } }));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    }
    const unauthorized = await app.handle(new Request("http://localhost/api/info/bpm"));
    expect(unauthorized.status).toBe(401);
  } finally { db.close(); }
});
