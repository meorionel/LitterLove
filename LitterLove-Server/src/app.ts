import { Elysia } from "elysia";
import { createLogger, type Logger } from "./lib/logger";
import { ApiKeyAuth } from "./middleware/auth";

export function createApp(options: { logger?: Logger; auth?: ApiKeyAuth } = {}) {
  const logger = options.logger ?? createLogger();
  const auth = options.auth ?? new ApiKeyAuth(process.env.API_KEY ?? "");
  const requests = new WeakMap<Request, { requestId: string; start: number; path: string }>();
  return new Elysia()
    .onRequest(({ request, set }) => {
      const requestId = crypto.randomUUID();
      requests.set(request, { requestId, start: performance.now(), path: new URL(request.url).pathname });
      set.headers["x-request-id"] = requestId;
    })
    .onRequest(({ request, set }) => {
      if (!auth.verifyHeaders(request.headers)) {
        set.status = 401;
        return { error: { code: "UNAUTHORIZED", message: "Invalid or missing API key" } };
      }
    })
    .onError(({ code, set }) => {
      if (code === "NOT_FOUND") {
        set.status = 404;
        return { error: { code: "NOT_FOUND", message: "Route not found" } };
      }
      if (code === "VALIDATION" || code === "PARSE") {
        set.status = 400;
        return { error: { code: "INVALID_REQUEST", message: "Invalid request" } };
      }
      set.status = 500;
      // Errors may contain credentials or health data; log only the category.
      logger.error({ code }, "http.error");
      return { error: { code: "INTERNAL_ERROR", message: "Internal server error" } };
    })
    .onAfterResponse(({ request, set }) => {
      const context = requests.get(request);
      if (!context) return;
      logger.info({
        requestId: context.requestId,
        method: request.method,
        path: context.path,
        status: Number(set.status ?? 200),
        durationMs: Math.round((performance.now() - context.start) * 100) / 100,
      }, "http.request");
    })
    .get("/", () => ({ service: "litterlove-server", status: "ok" }));
}
