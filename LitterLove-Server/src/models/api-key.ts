import { randomBytes } from "node:crypto";
import type { Database } from "bun:sqlite";
import { ApiKeyAuth } from "../middleware/auth";

export function loadOrCreateApiKey(db: Database) {
  return db.transaction(() => {
    const stored = db.query<{ value: string }, []>("SELECT value FROM server_settings WHERE name='api_key'").get();
    if (stored) {
      // A damaged key must fail startup rather than silently invalidate clients.
      new ApiKeyAuth(stored.value);
      return { key: stored.value, created: false };
    }
    const key = randomBytes(32).toString("hex");
    db.query("INSERT INTO server_settings (name,value) VALUES ('api_key',?)").run(key);
    return { key, created: true };
  }).immediate();
}
