import { readConfig } from "./config";
import { startServer } from "./server";
import { createLogger, formatTerminalLog } from "./lib/logger";

const logger = createLogger();
let server: ReturnType<typeof startServer>;
try {
  const config = readConfig();
  server = startServer({ ...config, logger });
  // Intentional one-time credential output, independent of the configured log level.
  if (server.createdApiKey) process.stdout.write(formatTerminalLog({
    time: Date.now(), level: 30, msg: `API Key (first startup): ${server.createdApiKey}`,
  }));
  logger.info({ hostname: config.hostname, port: server.port }, "server.started");
} catch {
  logger.fatal("server.start_failed: check PORT, HOST and DATABASE_PATH (including stored credentials)");
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    logger.info({ signal }, "server.stopping");
    try { await server.close(); logger.flush(); }
    catch { logger.fatal("server.stop_failed"); process.exitCode = 1; }
  });
}
