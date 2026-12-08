import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get()!.user_version;
    if (version > 2) throw new Error("Unsupported database schema version");
    if (version === 0) db.transaction(() => {
      db.exec(`
        CREATE TABLE samples (
          collector_id TEXT NOT NULL, bucket INTEGER NOT NULL, captured_at INTEGER NOT NULL, device_key TEXT,
          bpm REAL, bpm_at INTEGER, steps INTEGER, steps_at INTEGER, battery REAL, battery_at INTEGER,
          charging INTEGER, charging_at INTEGER, sleeping INTEGER, sleeping_at INTEGER,
          sleep_start INTEGER, sleep_end INTEGER, sleep_finished INTEGER, sleep_observed_at INTEGER,
          connected INTEGER, status TEXT NOT NULL,
          phone_latitude REAL, phone_longitude REAL, phone_location_accuracy REAL,
          phone_location_at INTEGER, phone_location_age_ms INTEGER, phone_location_provider TEXT,
          phone_location_mock INTEGER, phone_location_status TEXT,
          phone_foreground_package TEXT, phone_foreground_label TEXT, phone_foreground_at INTEGER,
          phone_foreground_event_at INTEGER, phone_foreground_status TEXT,
          phone_screen_interactive INTEGER, phone_screen_locked INTEGER,
          PRIMARY KEY (collector_id, bucket)
        );
        CREATE INDEX samples_device_bucket ON samples(collector_id, device_key, bucket);
        CREATE TABLE sleep_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT, collector_id TEXT NOT NULL, device_key TEXT NOT NULL,
          bed INTEGER NOT NULL, end INTEGER NOT NULL, finished INTEGER NOT NULL, bytes INTEGER NOT NULL,
          first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
          UNIQUE (collector_id, device_key, bed, end, finished, bytes)
        );
        CREATE INDEX sleep_reports_collector_id ON sleep_reports(collector_id, id);
        CREATE INDEX sleep_reports_seen ON sleep_reports(collector_id, first_seen);
        PRAGMA user_version = 1;
      `);
    }).immediate();
    if (version < 2) db.transaction(() => {
      db.exec("CREATE TABLE server_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL); PRAGMA user_version=2;");
    }).immediate();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
