import type { DataModel } from "../models/data";
import { listSchema, uploadSchema } from "../validation/data";

export class DataController {
  constructor(private readonly model: DataModel) {}

  upload(input: unknown) { return this.model.upload(uploadSchema.parse(input)); }
  samples(input: unknown) { return this.model.samples(listSchema.parse(input)); }
  sleepReports(input: unknown) { return this.model.sleepReports(listSchema.parse(input)); }
}
