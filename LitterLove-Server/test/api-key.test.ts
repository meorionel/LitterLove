import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase } from "../src/models/database";
import { loadOrCreateApiKey } from "../src/models/api-key";

test("generates a random key once and retains it across database reopen", () => {
  const directory = mkdtempSync(join(tmpdir(), "litterlove-key-"));
  try {
    const path = join(directory, "data.sqlite");
    let db = openDatabase(path);
    const first = loadOrCreateApiKey(db);
    expect(first.created).toBe(true);
    expect(first.key).toMatch(/^[a-f0-9]{64}$/);
    expect(loadOrCreateApiKey(db)).toEqual({ key: first.key, created: false });
    db.close();
    db = openDatabase(path);
    expect(loadOrCreateApiKey(db)).toEqual({ key: first.key, created: false });
    db.close();
    const other = openDatabase(":memory:");
    expect(loadOrCreateApiKey(other).key).not.toBe(first.key);
    other.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("migrates v1 without deleting health data and refuses corrupted stored keys", () => {
  // Reopen a real v1 fixture to exercise the migration.
  const directory = mkdtempSync(join(tmpdir(), "litterlove-migrate-"));
  try {
    const path = join(directory, "v1.sqlite");
    let legacy = openDatabase(path);
    legacy.exec("DROP TABLE server_settings; PRAGMA user_version=1; INSERT INTO samples (collector_id,bucket,captured_at,status) VALUES ('legacy',60000,80000,'partial')");
    legacy.close();
    legacy = openDatabase(path);
    expect(legacy.query("SELECT collector_id FROM samples").get()).toEqual({ collector_id: "legacy" });
    loadOrCreateApiKey(legacy);
    legacy.exec("UPDATE server_settings SET value='corrupt' WHERE name='api_key'");
    expect(() => loadOrCreateApiKey(legacy)).toThrow();
    legacy.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
