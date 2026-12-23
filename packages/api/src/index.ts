import { OpenAPIHono } from "@hono/zod-openapi";
import { AppError } from "@whimview/shared";
import { requestId } from "hono/request-id";
import type { ApiDeps, ApiEnv } from "./env.ts";
import { errorBody, toAppError } from "./errors.ts";
import { healthRoutes } from "./health.ts";

export type { ApiDeps } from "./env.ts";

/** 对外接口的唯一入口，挂在 /api。业务接口从 P1 起挂到 /api/v1 下。 */
export function createApi(deps: ApiDeps) {
  const app = new OpenAPIHono<ApiEnv>({
    defaultHook: (result) => {
      if (result.success) return;
      const problems = result.error.issues.map(
        (i) => `${i.path.join(".") || "body"}: ${i.message}`,
      );
      throw new AppError("invalid_request", problems.join("; "), { cause: result.error });
    },
  }).basePath("/api");

  app.use(requestId());
  app.use(async (c, next) => {
    await next();
    // 默认不缓存；个别接口要缓存就自己设。
    if (!c.res.headers.has("cache-control")) c.res.headers.set("cache-control", "no-store");
  });

  app.notFound((c) => c.json(errorBody(c, new AppError("not_found", "没有这个接口")), 404));
  app.onError((cause, c) => {
    const error = toAppError(cause);
    if (error.status >= 500) {
      const context = { requestId: c.get("requestId"), method: c.req.method, path: c.req.path };
      deps.onError(error.cause ?? error, context);
    }
    return c.json(errorBody(c, error), error.status);
  });

  app.route("/", healthRoutes(deps));
  // 登录接口由登录组件自己定义格式，只给本站页面用，不进 OpenAPI 文档。
  app.on(["GET", "POST"], "/auth/*", (c) => deps.auth(c.req.raw));
  app.doc31("/v1/openapi.json", {
    openapi: "3.1.0",
    info: { title: "Whimview API", version: "1.0.0" },
  });
  return app;
}
