import type { DataModel } from "../models/data";
import { infoQuerySchema, infoTypeSchema, listSchema, uploadSchema } from "../validation/data";
import type { Logger } from "../lib/logger";

export class DataController {
  constructor(private readonly model: DataModel, private readonly logger?: Logger) {}

  upload(input: unknown) {
    const batch = uploadSchema.parse(input);
    const result = this.model.upload(batch);
    this.logger?.info({ ...batch, result }, "data.received");
    return result;
  }
  samples(input: unknown) { return this.model.samples(listSchema.parse(input)); }
  sleepReports(input: unknown) { return this.model.sleepReports(listSchema.parse(input)); }
  info(type: unknown, input: unknown) { return this.model.info(infoTypeSchema.parse(type), infoQuerySchema.parse(input)); }
}
