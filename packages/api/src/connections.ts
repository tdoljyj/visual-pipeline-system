import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { AppError } from "@whimview/shared";
import type { ApiDeps, ApiEnv } from "./env.ts";
import { errorResponses } from "./errors.ts";

const deleteConnection = createRoute({
  method: "delete",
  path: "/connections/{connectionId}",
  tags: ["connections"],
  summary: "断开一个 Agent，立刻生效；已经断开的也算成功",
  request: { params: z.object({ connectionId: z.uuid() }) },
  responses: {
    204: { description: "完成" },
    ...errorResponses("invalid_request", "unauthenticated", "forbidden"),
  },
});

export function connectionRoutes({
  getUser,
  removeConnection,
}: Pick<ApiDeps, "getUser" | "removeConnection">) {
  return new OpenAPIHono<ApiEnv>().openapi(deleteConnection, async (c) => {
    const user = await getUser(c.req.raw.headers);
    if (!user) throw new AppError("unauthenticated", "请先登录");
    await removeConnection(user.id, c.req.valid("param").connectionId);
    return c.body(null, 204);
  });
}
