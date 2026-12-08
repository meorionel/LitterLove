import { z } from "zod";

const integer = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const timestamp = integer.positive();
const nullableTime = timestamp.nullable().default(null);
const flag = z.union([z.literal(0), z.literal(1)]);
const nullableFlag = flag.nullable().default(null);
const text = z.string().max(512).nullable().default(null);

// Names and units match LSPosed Store.java. Unknown readings stay NULL.
export const sampleSchema = z.object({
  bucket: timestamp.refine(value => value % 60000 === 0, "Must be a minute boundary in milliseconds"),
  captured_at: timestamp,
  device_key: z.string().max(256).nullable().default(null),
  bpm: z.number().gt(10).max(250).nullable().default(null), bpm_at: nullableTime,
  steps: integer.nullable().default(null), steps_at: nullableTime,
  battery: z.number().min(0).max(100).nullable().default(null), battery_at: nullableTime,
  charging: nullableFlag, charging_at: nullableTime,
  sleeping: nullableFlag, sleeping_at: nullableTime,
  sleep_start: nullableTime, sleep_end: nullableTime, sleep_finished: nullableFlag,
  sleep_observed_at: nullableTime, connected: nullableFlag,
  status: z.enum(["ok", "partial", "disconnected", "hook_unavailable", "delayed"]),
  phone_latitude: z.number().min(-90).max(90).nullable().default(null),
  phone_longitude: z.number().min(-180).max(180).nullable().default(null),
  phone_location_accuracy: z.number().nonnegative().nullable().default(null),
  phone_location_at: nullableTime,
  phone_location_age_ms: integer.nullable().default(null),
  phone_location_provider: text, phone_location_mock: nullableFlag, phone_location_status: text,
  phone_foreground_package: text, phone_foreground_label: text,
  phone_foreground_at: nullableTime, phone_foreground_event_at: nullableTime,
  phone_foreground_status: text, phone_screen_interactive: nullableFlag, phone_screen_locked: nullableFlag,
}).refine(row => row.captured_at >= row.bucket, "Capture cannot precede minute bucket")
  .refine(row => row.sleep_start === null || row.sleep_end === null || row.sleep_end >= row.sleep_start, "Invalid sleep interval");

export const sleepReportSchema = z.object({
  // The Android row id is local; it is deliberately stripped on upload.
  device_key: z.string().min(1).max(256),
  bed: timestamp, end: timestamp, finished: flag, bytes: integer,
  first_seen: timestamp, last_seen: timestamp,
}).refine(row => row.end >= row.bed && row.last_seen >= row.first_seen, "Invalid sleep interval or observation times");

export const collectorIdSchema = z.string().trim().min(1).max(128);

export const uploadSchema = z.object({
  version: z.literal(1),
  collector_id: collectorIdSchema,
  samples: z.array(sampleSchema).max(500).default([]),
  sleep_reports: z.array(sleepReportSchema).max(500).default([]),
}).strict().refine(batch => batch.samples.length + batch.sleep_reports.length > 0, "Empty upload");

const queryInteger = z.preprocess(value => typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value, integer);
export const listSchema = z.object({
  collector_id: z.string().trim().min(1).max(128).optional(),
  device_key: z.string().max(256).optional(),
  from: queryInteger.optional(), to: queryInteger.optional(), after: queryInteger.optional(),
  limit: z.preprocess(value => typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
    z.number().int().min(1).max(500).default(100)),
}).strict().refine(query => query.from === undefined || query.to === undefined || query.from <= query.to, "Invalid time range");

export const infoTypeSchema = sampleSchema.keyof();
export const infoQuerySchema = z.object({
  collector_id: listSchema.shape.collector_id,
  device_key: listSchema.shape.device_key,
}).strict();

export type InfoType = z.infer<typeof infoTypeSchema>;
export type InfoQuery = z.infer<typeof infoQuerySchema>;
export type Sample = z.infer<typeof sampleSchema>;
export type SleepReport = z.infer<typeof sleepReportSchema>;
export type Upload = z.infer<typeof uploadSchema>;
export type ListQuery = z.infer<typeof listSchema>;
