import pino, { type DestinationStream, type LoggerOptions } from "pino";

interface LogRecord {
  time: string | number;
  level: number;
  msg?: string;
  [field: string]: unknown;
}

export function formatTerminalLog(record: LogRecord): string {
  const date = new Date(record.time);
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(part => String(part).padStart(2, "0")).join(":");
  const level = (pino.levels.labels[record.level] ?? String(record.level)).toUpperCase();
  const details = Object.entries(record)
    .filter(([key]) => !["time", "level", "msg", "pid", "service"].includes(key))
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(" ");
  const text = [record.msg, details].filter(Boolean).join(" ")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `[${time}] ${level} ${text}\n`;
}

export function createTerminalDestination(output: DestinationStream = process.stdout): DestinationStream {
  return {
    write(chunk: string) {
      // Pino supplies complete JSON lines after serializers and credential redaction.
      for (const line of chunk.split("\n")) {
        if (line) output.write(formatTerminalLog(JSON.parse(line) as LogRecord));
      }
    },
  };
}

export function createLogger(options: LoggerOptions = {}, destination?: DestinationStream) {
  const settings: LoggerOptions = {
    level: process.env.LOG_LEVEL ?? "info",
    base: { service: "litterlove-server" },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...options,
    redact: {
      paths: ["apiKey", "api_key", "authorization", "*.apiKey", "*.api_key", "*.authorization", 'headers["x-api-key"]'],
      censor: "[REDACTED]",
    },
  };
  return pino(settings, destination ?? createTerminalDestination());
}

export type Logger = ReturnType<typeof createLogger>;
