import { z } from "@hono/zod-openapi";
import { AppError, ERROR_STATUS, type ErrorCode } from "@whimview/shared";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ApiEnv } from "./env.ts";

export const errorSchema = z
  .object({
    error: z.object({
      code: z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]),
      message: z.string(),
      requestId: z.string(),
    }),
  })
  .openapi("Error");

interface ErrorResponse {
  description: string;
  content: { "application/json": { schema: typeof errorSchema } };
}

/** 给 createRoute 的 responses 用：列出这个接口会返回的错误。 */
export function errorResponses<Code extends ErrorCode>(...codes: Code[]) {
  return Object.fromEntries(
    codes.map((code) => [
      ERROR_STATUS[code],
      { description: code, content: { "application/json": { schema: errorSchema } } },
    ]),
  ) as unknown as { [C in Code as (typeof ERROR_STATUS)[C]]: ErrorResponse };
}

function fromHttpStatus(status: number): ErrorCode {
  const known = Object.entries(ERROR_STATUS).find(([, value]) => value === status);
  if (known) return known[0] as ErrorCode;
  return status < 500 ? "invalid_request" : "internal";
}

/** 业务错误原样返回；意料之外的错误只给编号，细节留在日志里。 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof HTTPException) {
    const code = fromHttpStatus(error.status);
    if (code !== "internal") return new AppError(code, error.message || code, { cause: error });
  }
  return new AppError("internal", "服务出错了，请稍后再试", { cause: error });
}

export function errorBody(c: Context<ApiEnv>, error: AppError) {
  return { error: { code: error.code, message: error.message, requestId: c.get("requestId") } };
}
