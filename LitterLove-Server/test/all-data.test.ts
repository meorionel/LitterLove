import { test, expect } from "bun:test";
import { openDatabase } from "../src/models/database";
import { DataModel } from "../src/models/data";
import { DataController } from "../src/controllers/data";
import { batch, sample } from "./fixtures";

test("global queries paginate across collectors sharing the same minute", () => {
  const db = openDatabase(":memory:");
  try {
    const controller = new DataController(new DataModel(db));
    controller.upload(batch);
    controller.upload({ ...batch, collector_id: "phone-b" });
    controller.upload({ ...batch, samples: [{ ...sample, bucket: sample.bucket + 60000, captured_at: sample.bucket + 60000 }] });
    const first = controller.samples({ limit: 1 });
    const second = controller.samples({ limit: 1, after: first.next_after });
    const third = controller.samples({ limit: 1, after: second.next_after });
    expect([first.items[0]!.collector_id, second.items[0]!.collector_id, third.items[0]!.collector_id]).toEqual(["phone-a", "phone-b", "phone-a"]);
    expect(third.next_after).toBeNull();
    expect(controller.sleepReports({}).items).toHaveLength(2);
    expect(controller.samples({ collector_id: "phone-a" }).items).toHaveLength(2);
  } finally { db.close(); }
});
