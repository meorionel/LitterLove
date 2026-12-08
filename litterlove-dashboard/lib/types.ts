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
export type EndpointPath = "/" | "/api/samples" | "/api/sleep-reports";
export type Query = Record<string, string | number>;
