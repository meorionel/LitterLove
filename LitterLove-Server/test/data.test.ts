import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/models/database";
import { DataModel } from "../src/models/data";
import { DataController } from "../src/controllers/data";
import { batch, sample, sleepReport } from "./fixtures";

const directory = mkdtempSync(join(tmpdir(), "litterlove-model-"));
afterEach(() => rmSync(directory, { recursive: true, force: true }));

test("real SQLite survives restart and preserves nulls, fields and collector isolation", () => {
  const path = join(directory, "nested/data.sqlite");
  let db = openDatabase(path);
  let controller = new DataController(new DataModel(db));
  expect(controller.upload(batch).samples).toEqual({ received: 1, inserted: 1, duplicates: 0 });
  expect(controller.upload(batch).samples).toEqual({ received: 1, inserted: 0, duplicates: 1 });
  controller.upload({ ...batch, collector_id: "phone-b", samples: [{ ...sample, bpm: 99 }] });
  controller.upload({ ...batch, samples: [{ bucket: 1800000060000, captured_at: 1800000080000, device_key: "", status: "hook_unavailable" }], sleep_reports: [] });
  db.close();
  db = openDatabase(path);
  controller = new DataController(new DataModel(db));
  const page = controller.samples({ collector_id: "phone-a", limit: 1 });
  expect(page.items[0]).toMatchObject(sample);
  expect(page.next_after).toBe(1800000000000);
  const next = controller.samples({ collector_id: "phone-a", after: page.next_after });
  expect(next.items).toHaveLength(1);
  expect(next.items[0]).toMatchObject({ bpm: null, sleeping: null, phone_latitude: null, device_key: "" });
  expect(next.next_after).toBeNull();
  expect(controller.samples({ collector_id: "phone-b" }).items[0]).toMatchObject({ bpm: 99 });
  expect(controller.samples({ collector_id: "phone-a", device_key: "band-a", from: 1800000000000, to: 1800000000000 }).items).toHaveLength(1);
  expect(controller.samples({ collector_id: "' OR 1=1 --" }).items).toHaveLength(0);
  db.close();
});

test("sleep deduplication preserves first_seen, grows last_seen and isolates devices", () => {
  const db = openDatabase(":memory:");
  const controller = new DataController(new DataModel(db));
  controller.upload(batch);
  controller.upload({ ...batch, samples: [], sleep_reports: [
    { ...sleepReport, first_seen: 1800000030000, last_seen: 1800000120000 },
    { ...sleepReport, device_key: "band-b" },
  ] });
  const rows = controller.sleepReports({ collector_id: "phone-a" }).items;
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ first_seen: 1800000000000, last_seen: 1800000120000 });
  expect(controller.sleepReports({ collector_id: "phone-a", limit: 1 }).next_after).toBe(rows[0]!.id);
  db.close();
});

test("rejects invalid batches before writes and rolls back SQL failure across both tables", () => {
  const db = openDatabase(":memory:");
  const controller = new DataController(new DataModel(db));
  for (const invalid of [
    { ...batch, version: 2 }, { ...batch, collector_id: "" },
    { ...batch, samples: [] , sleep_reports: [] },
    { ...batch, samples: [sample, { ...sample, bucket: 1 }] },
    { ...batch, samples: [{ ...sample, phone_latitude: 91 }] },
    { ...batch, samples: [{ ...sample, battery: 101 }] },
    { ...batch, samples: [{ ...sample, sleeping: true }] },
    { ...batch, samples: [{ ...sample, bpm: NaN }] },
    { ...batch, samples: Array(501).fill(sample) },
    { ...batch, sleep_reports: [{ ...sleepReport, end: 1 }] },
  ]) expect(() => controller.upload(invalid)).toThrow();
  expect(controller.samples({ collector_id: "phone-a" }).items).toHaveLength(0);
  db.exec("CREATE TRIGGER fail_sleep BEFORE INSERT ON sleep_reports BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  expect(() => controller.upload(batch)).toThrow();
  expect(controller.samples({ collector_id: "phone-a" }).items).toHaveLength(0);
  for (const query of [{ collector_id: "phone-a", limit: 501 }, { collector_id: "phone-a", from: 2, to: 1 }, { collector_id: "phone-a", limit: "bad" }]) {
    expect(() => controller.samples(query)).toThrow();
  }
  db.close();
});
