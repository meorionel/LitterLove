export type Connection = {
  baseUrl: string;
  apiKey: string;
  deviceKey?: string;
  remember: boolean;
};

export type Sample = {
  collector_id: string;
  bucket: number;
  captured_at: number;
  device_key: string | null;
  status: "ok" | "partial" | "disconnected" | "hook_unavailable" | "delayed";
  bpm: number | null;
  steps: number | null;
  battery: number | null;
  charging: number | null;
  sleeping: number | null;
  connected: number | null;
  phone_foreground_label?: string | null;
  phone_foreground_package?: string | null;
  phone_screen_interactive?: number | null;
  phone_screen_locked?: number | null;
  phone_location_status?: string | null;
  [key: string]: unknown;
};

export type SleepReport = {
  id: number;
  collector_id: string;
  device_key: string;
  bed: number;
  end: number;
  finished: number;
  bytes: number;
  first_seen: number;
  last_seen: number;
};

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };
export type PageResult<T> = { items: T[]; next_after: number | null };
export const infoTypes = [
  "bucket",
  "captured_at",
  "device_key",
  "bpm",
  "bpm_at",
  "steps",
  "steps_at",
  "battery",
  "battery_at",
  "charging",
  "charging_at",
  "sleeping",
  "sleeping_at",
  "sleep_start",
  "sleep_end",
  "sleep_finished",
  "sleep_observed_at",
  "connected",
  "status",
  "phone_latitude",
  "phone_longitude",
  "phone_location_accuracy",
  "phone_location_at",
  "phone_location_age_ms",
  "phone_location_provider",
  "phone_location_mock",
  "phone_location_status",
  "phone_foreground_package",
  "phone_foreground_label",
  "phone_foreground_at",
  "phone_foreground_event_at",
  "phone_foreground_status",
  "phone_screen_interactive",
  "phone_screen_locked",
] as const;
export type InfoType = (typeof infoTypes)[number];
export type InfoReading<T = string | number | null> = {
  type: InfoType;
  value: T;
  collector_id: string;
  device_key: string | null;
  bucket: number;
  captured_at: number;
};
export type EndpointPath =
  "/" | "/api/collectors" | "/api/samples" | "/api/sleep-reports" | `/api/info/${InfoType}`;
export type Collector = {
  collector_id: string;
  device_key: string | null;
  last_sample_at: number | null;
  connected: boolean;
};
export type Query = Record<string, string | number>;
