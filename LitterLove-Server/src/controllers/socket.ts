import type { Server, Socket } from "socket.io";
import type { DataController } from "./data";
import type { ApiKeyAuth } from "../middleware/auth";
import type { Logger } from "../lib/logger";
import { execute, failure, type ApiResponse } from "../views/response";

export function registerSocketController(io: Server, controller: DataController, auth: ApiKeyAuth, logger: Logger) {
  function authorized(socket: Socket) {
    const headers = new Headers(socket.handshake.headers as Record<string, string>);
    return auth.verifyHeaders(headers)
      && (socket.handshake.auth.apiKey === undefined || auth.verify(socket.handshake.auth.apiKey));
  }

  io.use((socket, next) => {
    if (authorized(socket)) next();
    else next(new Error("Unauthorized"));
  });

  io.on("connection", socket => {
    const log = logger.child({ socketId: socket.id });
    log.info("socket.connected");
    socket.use((_packet, next) => {
      if (authorized(socket)) next();
      else { next(new Error("Unauthorized")); socket.disconnect(true); }
    });
    socket.on("error", () => log.warn("socket.error"));
    socket.on("disconnect", reason => log.info({ reason }, "socket.disconnected"));

    function bind(event: string, action: (input: unknown) => unknown) {
      socket.on(event, (input: unknown, ack: unknown) => {
        if (typeof ack !== "function") {
          socket.emit("protocol:error", failure("ACK_REQUIRED", "An acknowledgement callback is required"));
          return;
        }
        const result = execute(() => action(input), log);
        (ack as (result: ApiResponse<unknown>) => void)(result);
        log.info({ event, ok: result.ok, ...(!result.ok ? { code: result.error.code } : {}) }, "socket.event");
      });
    }
    bind("data:upload", input => controller.upload(input));
    bind("samples:list", input => controller.samples(input));
    bind("sleep-reports:list", input => controller.sleepReports(input));
  });
}
