import { createApp } from "./app";
import { createLogger } from "./lib/logger";

const logger = createLogger();
const app = createApp({ logger }).listen(Number(process.env.PORT ?? 3000));
logger.info({ hostname: app.server?.hostname, port: app.server?.port }, "server.started");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    logger.info({ signal }, "server.stopping");
    await app.stop();
    logger.flush();
  });
}
