import { Elysia } from "elysia";
import type { DataController } from "./data";
import type { Logger } from "../lib/logger";
import { execute, httpResponse } from "../views/response";

export function dataRoutes(controller: DataController, logger: Logger) {
  return new Elysia({ prefix: "/api" })
    .get("/collectors", ({ query }) => httpResponse(execute(() => ({ items: controller.collectors(query) }), logger)))
    .get("/info/:type", ({ params, query }) => httpResponse(execute(() => controller.info(params.type, query), logger)))
    .get("/samples", ({ query }) => httpResponse(execute(() => controller.samples(query), logger)))
    .get("/sleep-reports", ({ query }) => httpResponse(execute(() => controller.sleepReports(query), logger)));
}
