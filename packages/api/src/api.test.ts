import { createRoute, z } from "@hono/zod-openapi";
import { AppError } from "@whimview/shared";
import { expect, test, vi } from "vitest";
import type { ApiDeps } from "./env.ts";
import { createApi } from "./index.ts";

function setup(
  ping: () => Promise<void> = async () => undefined,
  getUser: ApiDeps["getUser"] = async () => null,
) {
  const onError = vi.fn();
  const auth = vi.fn(async (request: Request) => Response.json({ url: request.url }));
  const db = () => {
    throw new Error("这些测试不该碰数据库");
  };
  const removeConnection = vi.fn();
  const deps = { db, getUser, ping, auth, removeConnection, onError };
  return { api: createApi(deps), auth, removeConnection, onError };
}

test("存活检查不碰数据库", async () => {
  const ping = vi.fn(async () => undefined);
  const response = await setup(ping).api.request("/api/healthz");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(ping).not.toHaveBeenCalled();
});

test("就绪检查：数据库连不上返回 503，原因进日志、不给调用方", async () => {
  const cause = new Error("connect ECONNREFUSED 10.0.0.5:5432");
  const { api, onError } = setup(async () => {
    throw cause;
  });
  const response = await api.request("/api/readyz");
  const text = await response.text();
  expect(response.status).toBe(503);
  expect(JSON.parse(text)).toMatchObject({ error: { code: "unavailable" } });
  expect(text).not.toContain("10.0.0.5");
  expect(onError).toHaveBeenCalledWith(cause, expect.objectContaining({ path: "/api/readyz" }));
  expect((await setup().api.request("/api/readyz")).status).toBe(200);
});

test("出错的格式统一，请求编号和响应头一致", async () => {
  const response = await setup().api.request("/api/v1/nope", {
    headers: { "x-request-id": "req-1" },
  });
  expect(response.status).toBe(404);
  expect(response.headers.get("x-request-id")).toBe("req-1");
  expect(await response.json()).toEqual({
    error: { code: "not_found", message: "没有这个接口", requestId: "req-1" },
  });
});

test("登录请求原样交给登录组件", async () => {
  const { api, auth } = setup();
  const response = await api.request("/api/auth/sign-in/email", { method: "POST", body: "{}" });
  expect(await response.json()).toEqual({ url: "http://localhost/api/auth/sign-in/email" });
  expect(auth).toHaveBeenCalledOnce();
  expect((await api.request("/api/auth/x", { method: "DELETE" })).status).toBe(404);
});

test("业务错误按错误码返回；意外错误不泄露细节", async () => {
  const { api, onError } = setup();
  api.get("/conflict", () => {
    throw new AppError("conflict", "邮箱已注册");
  });
  api.get("/boom", () => {
    throw new Error("secret stack");
  });
  const conflict = await api.request("/api/conflict");
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ error: { message: "邮箱已注册" } });
  expect(onError).not.toHaveBeenCalled();
  const boom = await api.request("/api/boom");
  expect(boom.status).toBe(500);
  expect(await boom.text()).not.toContain("secret");
  expect(onError).toHaveBeenCalledOnce();
});

test("参数不合格统一返回 400，并说明是哪一项", async () => {
  const { api } = setup();
  const route = createRoute({
    method: "get",
    path: "/items",
    request: { query: z.object({ limit: z.coerce.number().int().max(100) }) },
    responses: { 204: { description: "ok" } },
  });
  api.openapi(route, (c) => c.body(null, 204));
  expect((await api.request("/api/items?limit=10")).status).toBe(204);
  const bad = await api.request("/api/items?limit=999");
  expect(bad.status).toBe(400);
  expect(await bad.json()).toMatchObject({
    error: { code: "invalid_request", message: expect.stringContaining("limit") as string },
  });
});

test("断开 Agent：只能登录后断开自己的，别的网站发来的不算", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const path = `/api/v1/connections/${id}`;
  const guest = setup();
  expect((await guest.api.request(path, { method: "DELETE" })).status).toBe(401);
  expect(guest.removeConnection).not.toHaveBeenCalled();

  const user = { id: "u1" } as Awaited<ReturnType<ApiDeps["getUser"]>>;
  const { api, removeConnection } = setup(undefined, async () => user);
  const bad = await api.request("/api/v1/connections/x", { method: "DELETE" });
  expect(bad.status).toBe(400);
  const crossSite = await api.request(path, {
    method: "DELETE",
    headers: { "sec-fetch-site": "cross-site" },
  });
  expect(crossSite.status).toBe(403);
  expect(removeConnection).not.toHaveBeenCalled();
  expect((await api.request(path, { method: "DELETE" })).status).toBe(204);
  expect(removeConnection).toHaveBeenCalledExactlyOnceWith("u1", id);
});

test("接口文档是 OpenAPI 3.1，路径带 /api", async () => {
  const doc = (await (await setup().api.request("/api/v1/openapi.json")).json()) as {
    openapi: string;
    paths: object;
  };
  expect(doc.openapi).toBe("3.1.0");
  const files = "/api/v1/workspaces/{workspaceId}/files";
  const projects = "/api/v1/workspaces/{workspaceId}/projects";
  expect(Object.keys(doc.paths).sort()).toEqual([
    "/api/healthz",
    "/api/readyz",
    "/api/v1/connections/{connectionId}",
    files,
    `${files}/{fileId}`,
    `${files}/{fileId}/copy`,
    `${files}/{fileId}/design`,
    `${files}/{fileId}/design/revision`,
    `${files}/{fileId}/design/versions`,
    `${files}/{fileId}/design/versions/{versionId}`,
    `${files}/{fileId}/design/versions/{versionId}/restore`,
    `${files}/{fileId}/favorite`,
    `${files}/{fileId}/restore`,
    projects,
    `${projects}/{projectId}`,
  ]);
});
