import { Server as Engine } from "@socket.io/bun-engine";
import { Server } from "socket.io";
import { createApp } from "./app";
import { ApiKeyAuth } from "./middleware/auth";
import { createLogger, type Logger } from "./lib/logger";
import { openDatabase } from "./models/database";
import { DataModel } from "./models/data";
import { DataController } from "./controllers/data";
import { registerSocketController } from "./controllers/socket";
import { execute, failure } from "./views/response";
import { loadOrCreateApiKey } from "./models/api-key";
import { CollectorPresence } from "./controllers/presence";
import { collectorIdSchema } from "./validation/data";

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
      const presence = new CollectorPresence();
      const controller = new DataController(new DataModel(db), logger, presence);
      const app = createApp({ logger, auth, controller });
      const engine = new Engine({ path: "/socket.io/", maxHttpBufferSize: 1_000_000 });
      const io = new Server({ serveClient: false });
      io.bind(engine);
      registerSocketController(io, controller, auth, logger, presence);
      try {
        type EngineSocket = Parameters<typeof engine.onWebSocketOpen>[0];
        type SocketData = EngineSocket["data"] | { native: true; socketId: string; collectorId?: string };
        const nativeSockets = new Set<Bun.ServerWebSocket<SocketData>>();
        const server = Bun.serve<SocketData>({
          ...engine.handler(),
          websocket: {
            maxPayloadLength: 1_000_000,
            idleTimeout: 120,
            open(ws) {
              if (!("native" in ws.data)) return engine.onWebSocketOpen(ws as EngineSocket);
              nativeSockets.add(ws);
              if (ws.data.collectorId) presence.mark(ws.data.socketId, ws.data.collectorId);
              logger.info({ socketId: ws.data.socketId }, "ws.connected");
            },
            message(ws, message) {
              if (!("native" in ws.data)) return engine.onWebSocketMessage(ws as EngineSocket, message);
              let input: unknown;
              try {
                if (typeof message !== "string") throw new Error("Text JSON required");
                input = JSON.parse(message);
              } catch {
                ws.send(JSON.stringify(failure("INVALID_REQUEST", "Expected a JSON text upload")));
                return;
              }
              const result = execute(() => controller.upload(input), logger);
              if (result.ok) presence.mark(ws.data.socketId, (input as { collector_id: string }).collector_id);
              ws.send(JSON.stringify(result));
            },
            close(ws, code, reason) {
              if (!("native" in ws.data)) return engine.onWebSocketClose(ws as EngineSocket, code, reason);
              nativeSockets.delete(ws);
              presence.forget(ws.data.socketId);
              logger.info({ socketId: ws.data.socketId, code }, "ws.disconnected");
            },
          },
          hostname: options.hostname ?? "0.0.0.0",
          port: options.port ?? 3000,
          async fetch(request, bunServer) {
            const path = new URL(request.url).pathname;
            if (path === "/ws") {
              if (!auth.verifyHeaders(request.headers)) return Response.json(failure("UNAUTHORIZED", "Invalid or missing API key"), { status: 401 });
              const rawCollectorId = request.headers.get("x-collector-id");
              const parsedCollectorId = rawCollectorId === null ? undefined : collectorIdSchema.safeParse(rawCollectorId);
              if (parsedCollectorId && !parsedCollectorId.success) return Response.json(failure("INVALID_REQUEST", "Invalid collector ID"), { status: 400 });
              if (bunServer.upgrade(request, { data: { native: true, socketId: crypto.randomUUID(), collectorId: parsedCollectorId?.data } })) return;
              return Response.json(failure("UPGRADE_REQUIRED", "WebSocket upgrade required"), { status: 426 });
            }
            if (path !== "/socket.io" && !path.startsWith("/socket.io/")) return app.handle(request);
            const requestId = crypto.randomUUID();
            const start = performance.now();
            let response: Response;
            if (!auth.verifyHeaders(request.headers)) {
              response = Response.json(failure("UNAUTHORIZED", "Invalid or missing API key"), { status: 401 });
            } else if (path !== "/socket.io/") {
              response = Response.json(failure("NOT_FOUND", "Route not found"), { status: 404 });
            } else {
              response = await engine.handleRequest(request, bunServer as Bun.Server<EngineSocket["data"]>);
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
              for (const socket of nativeSockets) socket.close(1001, "Server stopping");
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
