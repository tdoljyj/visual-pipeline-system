import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { AppError } from "@whimview/shared";
import type { ApiDeps, ApiEnv } from "./env.ts";
import { errorResponses } from "./errors.ts";

const ok = {
  description: "正常",
  content: { "application/json": { schema: z.object({ status: z.literal("ok") }) } },
};

const healthz = createRoute({
  method: "get",
  path: "/healthz",
  tags: ["health"],
  summary: "进程是否活着，不查依赖",
  responses: { 200: ok },
});

const readyz = createRoute({
  method: "get",
  path: "/readyz",
  tags: ["health"],
  summary: "能否接流量，会查一次数据库",
  responses: { 200: ok, ...errorResponses("unavailable") },
});

export function healthRoutes({ ping }: Pick<ApiDeps, "ping">) {
  return new OpenAPIHono<ApiEnv>()
    .openapi(healthz, (c) => c.json({ status: "ok" as const }, 200))
    .openapi(readyz, async (c) => {
      try {
        await ping();
      } catch (error) {
        throw new AppError("unavailable", "数据库连不上", { cause: error });
      }
      return c.json({ status: "ok" as const }, 200);
    });
}
