import pino, { type DestinationStream, type LoggerOptions } from "pino";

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
  return destination ? pino(settings, destination) : pino(settings);
}

export type Logger = ReturnType<typeof createLogger>;
