export const apiKey = "integration-key-01234567890123456789";
export const sample = {
  bucket: 1800000000000, captured_at: 1800000020000, device_key: "band-a",
  bpm: 72, bpm_at: 1800000001000, steps: 1234, steps_at: 1800000002000,
  battery: 80, battery_at: 1800000003000, charging: 0, charging_at: 1800000004000,
  sleeping: null, sleeping_at: null, sleep_start: 1799900000, sleep_end: 1799930000,
  sleep_finished: 1, sleep_observed_at: 1800000000000, connected: 1, status: "ok",
  phone_latitude: 31.2, phone_longitude: 121.5, phone_location_accuracy: 8.5,
  phone_location_at: 1800000015000, phone_location_age_ms: 5000,
  phone_location_provider: "gps", phone_location_mock: 0, phone_location_status: "fresh",
  phone_foreground_package: "com.example.app", phone_foreground_label: "Example",
  phone_foreground_at: 1800000020000, phone_foreground_event_at: 1800000000000,
  phone_foreground_status: "ok", phone_screen_interactive: 1, phone_screen_locked: 0,
};
export const sleepReport = {
  id: 25, device_key: "band-a", bed: 1799900000, end: 1799930000, finished: 1,
  bytes: 32, first_seen: 1800000000000, last_seen: 1800000060000,
};
export const batch = { version: 1, collector_id: "phone-a", samples: [sample], sleep_reports: [sleepReport] };
