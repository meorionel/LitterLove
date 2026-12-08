import { Elysia } from "elysia";
import { createLogger, type Logger } from "./lib/logger";
import { ApiKeyAuth } from "./middleware/auth";
import type { DataController } from "./controllers/data";
import { dataRoutes } from "./controllers/http";
import { failure } from "./views/response";

export function createApp(options: { logger?: Logger; auth?: ApiKeyAuth; controller?: DataController } = {}) {
  const logger = options.logger ?? createLogger();
  const auth = options.auth ?? new ApiKeyAuth(process.env.API_KEY ?? "");
  const requests = new WeakMap<Request, { requestId: string; start: number; path: string }>();
  const app = new Elysia()
    .onRequest(({ request, set }) => {
      const requestId = crypto.randomUUID();
      requests.set(request, { requestId, start: performance.now(), path: new URL(request.url).pathname });
      set.headers["x-request-id"] = requestId;
    })
    .onRequest(({ request, set }) => {
      if (!auth.verifyHeaders(request.headers)) {
        set.status = 401;
        return failure("UNAUTHORIZED", "Invalid or missing API key");
      }
    })
    .onError(({ code, set }) => {
      if (code === "NOT_FOUND") {
        set.status = 404;
        return failure("NOT_FOUND", "Route not found");
      }
      if (code === "VALIDATION" || code === "PARSE") {
        set.status = 400;
        return failure("INVALID_REQUEST", "Invalid request");
      }
      set.status = 500;
      // Errors may contain credentials or health data; log only the category.
      logger.error({ code }, "http.error");
      return failure("INTERNAL_ERROR", "Internal server error");
    })
    .onAfterResponse(({ request, set, responseValue }) => {
      const context = requests.get(request);
      if (!context) return;
      logger.info({
        requestId: context.requestId,
        method: request.method,
        path: context.path,
        status: responseValue instanceof Response ? responseValue.status : Number(set.status ?? 200),
        durationMs: Math.round((performance.now() - context.start) * 100) / 100,
      }, "http.request");
    })
    .get("/", () => ({ ok: true, data: { service: "litterlove-server", status: "ok" } }));
  if (options.controller) app.use(dataRoutes(options.controller, logger));
  return app;
}
