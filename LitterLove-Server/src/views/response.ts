import { ZodError } from "zod";
import type { Logger } from "../lib/logger";

export type ErrorResponse = { ok: false; error: { code: string; message: string } };
export type ApiResponse<T> = { ok: true; data: T } | ErrorResponse;

export function failure(code: string, message: string): ErrorResponse {
  return { ok: false, error: { code, message } };
}

export function execute<T>(action: () => T, logger: Logger): ApiResponse<T> {
  try { return { ok: true, data: action() }; }
  catch (error) {
    if (error instanceof ZodError) return failure("INVALID_REQUEST", "Invalid request data");
    logger.error({ category: error instanceof Error ? error.name : "UnknownError" }, "data.error");
    return failure("INTERNAL_ERROR", "Internal server error");
  }
}

export function httpResponse<T>(result: ApiResponse<T>) {
  return Response.json(result, { status: result.ok ? 200 : result.error.code === "INVALID_REQUEST" ? 400 : 500 });
}
