import type { DataModel } from "../models/data";
import { infoQuerySchema, infoTypeSchema, listSchema, uploadSchema } from "../validation/data";
import type { Logger } from "../lib/logger";
import { z } from "zod";
import type { CollectorPresence } from "./presence";

export class DataController {
  constructor(private readonly model: DataModel, private readonly logger?: Logger, private readonly presence?: CollectorPresence) {}

  upload(input: unknown) {
    const batch = uploadSchema.parse(input);
    const result = this.model.upload(batch);
    this.logger?.info({ ...batch, result }, "data.received");
    return result;
  }
  samples(input: unknown) { return this.model.samples(listSchema.parse(input)); }
  sleepReports(input: unknown) { return this.model.sleepReports(listSchema.parse(input)); }
  info(type: unknown, input: unknown) { return this.model.info(infoTypeSchema.parse(type), infoQuerySchema.parse(input)); }
  collectors(input: unknown = {}) {
    z.object({}).strict().parse(input);
    const active = this.presence?.connectedIds() ?? new Set<string>();
    const known = new Map(this.model.collectors().map(row => [row.collector_id, row]));
    for (const collector_id of active) {
      if (!known.has(collector_id)) known.set(collector_id, { collector_id, device_key: null, last_sample_at: null });
    }
    return [...known.values()].map(row => ({ ...row, connected: active.has(row.collector_id) }))
      .sort((a, b) => Number(b.connected) - Number(a.connected) || a.collector_id.localeCompare(b.collector_id));
  }
}
