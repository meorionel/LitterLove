import { expect, test } from "bun:test";
import { openDatabase } from "../src/models/database";
import { DataModel } from "../src/models/data";
import { DataController } from "../src/controllers/data";
import { batch, sample } from "./fixtures";

test("collector list includes distinct sources and their latest device, including sleep-only sources", () => {
  const db = openDatabase(":memory:");
  try {
    const controller = new DataController(new DataModel(db));
    controller.upload(batch);
    controller.upload({ ...batch, collector_id: "phone-a", samples: [{ ...sample, bucket: sample.bucket + 60000, captured_at: sample.captured_at + 60000, device_key: "band-b" }], sleep_reports: [] });
    controller.upload({ ...batch, collector_id: "phone-b", samples: [], sleep_reports: batch.sleep_reports });
    expect(controller.collectors()).toEqual([
      { collector_id: "phone-a", device_key: "band-b", last_sample_at: 1800000080000, connected: false },
      { collector_id: "phone-b", device_key: null, last_sample_at: null, connected: false },
    ]);
  } finally { db.close(); }
});
