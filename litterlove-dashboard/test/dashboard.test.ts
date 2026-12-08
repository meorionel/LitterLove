import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeConnection } from "../lib/connection";
import { buildChartData, summarize, sleepDuration } from "../lib/health";
import type { Sample, SleepReport } from "../lib/types";

const sample = (bucket: number, values: Partial<Sample> = {}): Sample => ({
  collector_id: "test",
  device_key: "band",
  bucket,
  captured_at: bucket,
  status: "ok",
  bpm: null,
  steps: null,
  battery: null,
  charging: null,
  sleeping: null,
  connected: null,
  ...values,
});
const sleep = (
  bed: number,
  end: number,
  values: Partial<SleepReport> = {},
): SleepReport => ({
  id: 1,
  collector_id: "test",
  device_key: "band",
  bed,
  end,
  finished: 1,
  bytes: 10,
  first_seen: 1000,
  last_seen: 2000,
  ...values,
});

describe("connection settings", () => {
  it("normalizes a reverse-proxy base path and surrounding whitespace", () => {
    assert.deepEqual(
      normalizeConnection({
        baseUrl: " https://example.com/health/ ",
        apiKey: " a".trim() + "a".repeat(63),
        collectorId: " phone-1 ",
        remember: false,
      }),
      {
        baseUrl: "https://example.com/health",
        apiKey: "a".repeat(64),
        remember: false,
      },
    );
  });
  it("rejects URL credentials, queries, unsupported protocols, and malformed keys", () => {
    for (const baseUrl of [
      "file:///tmp/db",
      "https://user:pass@example.com",
      "https://example.com?key=x",
      "https://example.com/#secret",
    ]) {
      assert.throws(() =>
        normalizeConnection({
          baseUrl,
          apiKey: "a".repeat(64),
          collectorId: "x",
        }),
      );
    }
    for (const apiKey of ["short", "a".repeat(32) + " b", "a".repeat(4097)]) {
      assert.throws(() =>
        normalizeConnection({
          baseUrl: "http://localhost:3000",
          apiKey,
          collectorId: "x",
        }),
      );
    }
  });
});

describe("health aggregation", () => {
  it("keeps sleep time from different sources independent", () => {
    assert.equal(
      sleepDuration(
        [sleep(10, 30), sleep(10, 30, { collector_id: "other" })],
        0,
        100000,
      ),
      40000,
    );
  });
  it("does not sum cumulative steps or carry old readings over nulls", () => {
    const result = summarize([
      sample(60000, { bpm: 60, steps: 8000, battery: 85 }),
      sample(120000, { bpm: 80, steps: 8500 }),
      sample(180000, { bpm: null, steps: 12, battery: null }),
    ]);
    assert.equal(result.averageBpm, 70);
    assert.equal(result.steps, 12);
    assert.equal(result.battery, null);
    assert.equal(result.latest?.bpm, null);
    assert.equal(result.count, 3);
  });
  it("handles empty data without inventing zero readings", () => {
    assert.equal(summarize([]).averageBpm, null);
    assert.equal(summarize([]).steps, null);
  });
  it("buckets readings, preserves gaps, and uses the last cumulative step reading", () => {
    const points = buildChartData(
      [
        sample(60000, { bpm: 60, steps: 100 }),
        sample(120000, { bpm: 80, steps: 105 }),
        sample(600000, { bpm: 90, steps: 110 }),
      ],
      0,
      900000,
      300000,
    );
    assert.equal(points.length, 4);
    assert.deepEqual(points[0], {
      time: 0,
      bpm: 70,
      steps: 105,
      battery: null,
    });
    assert.equal(points[1].bpm, null);
    assert.equal(points[2].bpm, 90);
  });
  it("merges overlapping sleep fragments and clips them to the selected window", () => {
    assert.equal(
      sleepDuration(
        [sleep(10, 30), sleep(20, 50), sleep(60, 80)],
        20000,
        70000,
      ),
      40000,
    );
    assert.equal(sleepDuration([], 0, 100000), 0);
  });
});
