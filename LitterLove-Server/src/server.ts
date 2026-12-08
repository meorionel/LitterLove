import { Server as Engine } from "@socket.io/bun-engine";
import { Server } from "socket.io";
import { createApp } from "./app";
import { ApiKeyAuth } from "./middleware/auth";
import { createLogger, type Logger } from "./lib/logger";
import { openDatabase } from "./models/database";
import { DataModel } from "./models/data";
import { DataController } from "./controllers/data";
import { registerSocketController } from "./controllers/socket";
import { failure } from "./views/response";
import { loadOrCreateApiKey } from "./models/api-key";

export interface ServerOptions {
  databasePath: string;
  hostname?: string;
  port?: number;
  logger?: Logger;
}

export function startServer(options: ServerOptions) {
  const logger = options.logger ?? createLogger();
  const db = openDatabase(options.databasePath);
  try {
    return db.transaction(() => {
      const savedKey = loadOrCreateApiKey(db);
      const auth = new ApiKeyAuth(savedKey.key);
      const controller = new DataController(new DataModel(db));
      const app = createApp({ logger, auth, controller });
      const engine = new Engine({ path: "/socket.io/", maxHttpBufferSize: 1_000_000 });
      const io = new Server({ serveClient: false });
      io.bind(engine);
      registerSocketController(io, controller, auth, logger);
      try {
        // All WebSocket callbacks and connection state are owned by Socket.IO's engine.
        const server = Bun.serve({
          ...engine.handler(),
          hostname: options.hostname ?? "0.0.0.0",
          port: options.port ?? 3000,
          async fetch(request, bunServer) {
            const path = new URL(request.url).pathname;
            if (path !== "/socket.io" && !path.startsWith("/socket.io/")) return app.handle(request);
            const requestId = crypto.randomUUID();
            const start = performance.now();
            let response: Response;
            if (!auth.verifyHeaders(request.headers)) {
              response = Response.json(failure("UNAUTHORIZED", "Invalid or missing API key"), { status: 401 });
            } else if (path !== "/socket.io/") {
              response = Response.json(failure("NOT_FOUND", "Route not found"), { status: 404 });
            } else {
              response = await engine.handleRequest(request, bunServer);
            }
            response.headers.set("x-request-id", requestId);
            logger.info({ requestId, method: request.method, path, status: response.status,
              durationMs: Math.round((performance.now() - start) * 100) / 100 }, "http.request");
            return response;
          },
        });
        let closing: Promise<void> | undefined;
        return {
          port: server.port,
          createdApiKey: savedKey.created ? savedKey.key : undefined,
          close() {
            return closing ??= (async () => {
              await io.close();
              // Bun 1.3.x can leave stop() pending after a server-side WebSocket close
              // (oven-sh/bun#36223). It still unbinds the port and closes connections.
              // Socket.IO is already closed and database operations are synchronous.
              void server.stop(true).catch(() => logger.error("server.transport_stop_failed"));
              db.close();
            })();
          },
        };
      } catch (error) {
        engine.close();
        throw error;
      }
    }).immediate();
  } catch (error) {
    db.close();
    throw error;
  }
}
