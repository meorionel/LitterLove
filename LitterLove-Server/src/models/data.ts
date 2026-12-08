import type { Database, SQLQueryBindings } from "bun:sqlite";
import { sampleSchema, type InfoQuery, type InfoType, type ListQuery, type Sample, type SleepReport, type Upload } from "../validation/data";

type StoredSample = Sample & { collector_id: string };
type StoredSleepReport = SleepReport & { id: number; collector_id: string };

export class DataModel {
  constructor(private readonly db: Database) {}

  upload(batch: Upload) {
    // Both tables commit together. Only acknowledge after this transaction returns.
    return this.db.transaction(() => {
      const columns = Object.keys(sampleSchema.shape) as (keyof Sample)[];
      const insert = this.db.query(`INSERT INTO samples (collector_id,${columns.join(",")})
        VALUES (${Array(columns.length + 1).fill("?").join(",")})
        ON CONFLICT(collector_id,bucket) DO NOTHING`);
      let inserted = 0;
      for (const row of batch.samples) {
        inserted += insert.run(batch.collector_id, ...columns.map(column => row[column])).changes;
      }
      const sleep = this.db.query(`INSERT INTO sleep_reports
        (collector_id,device_key,bed,end,finished,bytes,first_seen,last_seen) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(collector_id,device_key,bed,end,finished,bytes) DO UPDATE SET
          first_seen=MIN(first_seen,excluded.first_seen), last_seen=MAX(last_seen,excluded.last_seen)`);
      for (const row of batch.sleep_reports) {
        sleep.run(batch.collector_id, row.device_key, row.bed, row.end, row.finished, row.bytes, row.first_seen, row.last_seen);
      }
      return {
        samples: { received: batch.samples.length, inserted, duplicates: batch.samples.length - inserted },
        sleep_reports: { received: batch.sleep_reports.length },
      };
    }).immediate();
  }

  samples(query: ListQuery) {
    return this.list<StoredSample>("samples", "bucket", "bucket", query);
  }

  sleepReports(query: ListQuery) {
    return this.list<StoredSleepReport>("sleep_reports", "id", "first_seen", query);
  }

  collectors() {
    return this.db.query<{
      collector_id: string; device_key: string | null; last_sample_at: number | null;
    }, []>(`SELECT sources.collector_id, latest.device_key, latest.captured_at AS last_sample_at
      FROM (SELECT collector_id FROM samples UNION SELECT collector_id FROM sleep_reports) AS sources
      LEFT JOIN samples AS latest ON latest.rowid = (
        SELECT rowid FROM samples WHERE collector_id = sources.collector_id
        ORDER BY bucket DESC, captured_at DESC LIMIT 1
      ) ORDER BY sources.collector_id`).all();
  }

  info(type: InfoType, query: InfoQuery) {
    const conditions: string[] = [];
    const bindings: SQLQueryBindings[] = [];
    for (const column of ["collector_id", "device_key"] as const) {
      if (query[column] !== undefined) { conditions.push(`${column} = ?`); bindings.push(query[column]); }
    }
    // The controller validates type against sampleSchema's field names before it becomes an SQL identifier.
    const row = this.db.query<{
      value: Sample[InfoType]; collector_id: string; device_key: string | null; bucket: number; captured_at: number;
    }, SQLQueryBindings[]>(`SELECT "${type}" AS value, collector_id, device_key, bucket, captured_at
      FROM samples ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
      ORDER BY bucket DESC, captured_at DESC, rowid DESC LIMIT 1`).get(...bindings);
    return row ? { type, ...row } : null;
  }

  private list<T extends Record<string, unknown>>(table: "samples" | "sleep_reports", cursor: "bucket" | "id", time: "bucket" | "first_seen", query: ListQuery) {
    const conditions = ["1 = 1"];
    const bindings: SQLQueryBindings[] = [];
    if (query.collector_id !== undefined) { conditions.push("collector_id = ?"); bindings.push(query.collector_id); }
    // Global minute queries need a unique cursor: several collectors can share a bucket.
    const pageCursor = table === "samples" && query.collector_id === undefined ? "rowid" : cursor;
    for (const [column, operator, value] of [
      ["device_key", "=", query.device_key], [time, ">=", query.from], [time, "<=", query.to], [pageCursor, ">", query.after],
    ] as const) {
      if (value !== undefined) { conditions.push(`${column} ${operator} ?`); bindings.push(value); }
    }
    const rows = this.db.query<T & { __cursor: number }, SQLQueryBindings[]>(`SELECT *, ${pageCursor} AS __cursor FROM ${table} WHERE ${conditions.join(" AND ")}
      ORDER BY ${pageCursor} ASC LIMIT ?`).all(...bindings, query.limit + 1);
    const more = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const items = page.map(row => { const { __cursor, ...item } = row; return item as unknown as T; });
    return { items, next_after: more ? page[page.length - 1]!.__cursor : null };
  }
}
