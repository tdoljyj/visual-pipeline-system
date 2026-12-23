import { registerUser } from "@whimview/core/identity";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { SCHEMA_VERSION } from "@whimview/design-model";
import type { UserId } from "@whimview/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createApi } from "./index.ts";

/** 测试里要从响应取的字段。 */
interface Body {
  id: string;
  archivedAt: string | null;
  versions: { id: string }[];
}

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

async function setup(name: string) {
  const { user, workspace } = await registerUser(t.db, { email: `${name}@example.com`, name });
  return { userId: user.id, base: `/api/v1/workspaces/${workspace.id}` };
}

function client(userId: UserId | null) {
  const onError = vi.fn();
  const api = createApi({
    db: () => t.db,
    getUser: async () => userId && { id: userId },
    ping: async () => undefined,
    auth: async () => new Response(),
    removeConnection: async () => undefined,
    onError,
  });
  return async (method: string, path: string, body?: unknown, headers = {}) => {
    const response = await api.request(path, {
      method,
      headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    expect(onError).not.toHaveBeenCalled();
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as Body };
  };
}

test("项目和文件从新建到回收站走一遍", async () => {
  const { userId, base } = await setup("flow");
  const call = client(userId);
  const project = await call("POST", `${base}/projects`, { name: " 官网 " });
  expect(project).toMatchObject({ status: 201, body: { name: "官网", archivedAt: null } });
  // 只返回接口里写明的字段。
  expect(Object.keys(project.body).sort()).toEqual([
    "archivedAt",
    "createdAt",
    "id",
    "name",
    "updatedAt",
  ]);
  const projectId = project.body.id;
  const file = await call("POST", `${base}/files`, { name: "首页", projectId });
  expect(file).toMatchObject({ status: 201, body: { name: "首页", projectId } });
  const path = `${base}/files/${file.body.id}`;
  expect(await call("PATCH", path, { name: "主页", projectId: null })).toMatchObject({
    status: 200,
    body: { name: "主页", projectId: null },
  });
  expect(await call("POST", `${path}/copy`, { name: "主页 2" })).toMatchObject({ status: 201 });
  expect((await call("PUT", `${path}/favorite`)).status).toBe(204);
  expect((await call("DELETE", `${path}/favorite`)).status).toBe(204);
  expect((await call("DELETE", path)).status).toBe(204);
  expect((await call("PATCH", path, { name: "x" })).status).toBe(404);
  expect(await call("POST", `${path}/restore`)).toMatchObject({ status: 200 });
  const archived = await call("PATCH", `${base}/projects/${projectId}`, { archived: true });
  expect(archived.body.archivedAt).toEqual(expect.any(String));
  expect((await call("PATCH", path, { projectId })).status).toBe(409);
});

test("没登录 401，外人 404，别的网站 403", async () => {
  const { userId, base } = await setup("owner");
  const mine = client(userId);
  const project = await mine("POST", `${base}/projects`, { name: "p" });
  const file = await mine("POST", `${base}/files`, { name: "f" });
  const onProject = `${base}/projects/${project.body.id}`;
  const onFile = `${base}/files/${file.body.id}`;
  const routes: [string, string, unknown?][] = [
    ["POST", `${base}/projects`, { name: "x" }],
    ["PATCH", onProject, { name: "x" }],
    ["POST", `${base}/files`, { name: "x" }],
    ["PATCH", onFile, { name: "x" }],
    ["POST", `${onFile}/copy`, { name: "x" }],
    ["DELETE", onFile],
    ["POST", `${onFile}/restore`],
    ["PUT", `${onFile}/favorite`],
    ["DELETE", `${onFile}/favorite`],
    [
      "PUT",
      `${onFile}/design`,
      {
        revision: 0,
        document: { schemaVersion: SCHEMA_VERSION, pages: [{ id: "p", name: "p", artboards: [] }] },
      },
    ],
  ];
  const version = `${onFile}/design/versions/00000000-0000-4000-8000-000000000000`;
  routes.push(
    ["POST", `${onFile}/design/versions`, { revision: 1, name: "x" }],
    ["PATCH", version, { name: "x" }],
    ["POST", `${version}/restore`, { revision: 1 }],
  );
  const nobody = client(null);
  const stranger = client((await setup("stranger")).userId);
  for (const [method, path, body] of routes) {
    expect((await nobody(method, path, body)).status).toBe(401);
    expect((await stranger(method, path, body)).status).toBe(404);
    for (const site of ["cross-site", "same-site"]) {
      expect((await mine(method, path, body, { "sec-fetch-site": site })).status).toBe(403);
    }
  }
  expect((await nobody("GET", `${onFile}/design`)).status).toBe(401);
  expect((await stranger("GET", `${onFile}/design`)).status).toBe(404);
  expect((await nobody("GET", `${onFile}/design/revision`)).status).toBe(401);
  expect((await stranger("GET", `${onFile}/design/revision`)).status).toBe(404);
  for (const path of [`${onFile}/design/versions`, version]) {
    expect((await nobody("GET", path)).status).toBe(401);
    expect((await stranger("GET", path)).status).toBe(404);
  }
  const same = await mine("PATCH", onFile, { name: "y" }, { "sec-fetch-site": "same-origin" });
  expect(same.status).toBe(200);
});

test("设计稿：保存、读回、冲突、复制，回收站里的存不进去", async () => {
  const { userId, base } = await setup("design");
  const call = client(userId);
  const file = await call("POST", `${base}/files`, { name: "首页" });
  const path = `${base}/files/${file.body.id}`;
  const document = {
    schemaVersion: SCHEMA_VERSION,
    pages: [{ id: "p", name: "页面", artboards: [] }],
  };
  const read = async (at: string) => (await call("GET", `${at}/design`)).body;
  const save = (revision: number, doc: unknown = document) =>
    call("PUT", `${path}/design`, { revision, document: doc });

  expect(await read(path)).toEqual({ revision: 0, document: null });
  expect(await save(0)).toEqual({ status: 200, body: { revision: 1 } });
  expect(await save(0)).toMatchObject({ status: 409 });
  expect(await save(1)).toEqual({ status: 200, body: { revision: 2 } });
  expect(await save(1)).toMatchObject({ status: 409 });
  expect(await save(2, { ...document, pages: [] })).toMatchObject({ status: 400 });
  expect(await save(2, "x".repeat(10 * 1024 * 1024))).toMatchObject({ status: 400 });
  expect(await read(path)).toEqual({ revision: 2, document });
  const latest = () => call("GET", `${path}/design/revision`);
  expect(await latest()).toEqual({ status: 200, body: { revision: 2 } });

  const copy = await call("POST", `${path}/copy`, { name: "首页 2" });
  expect(await read(`${base}/files/${copy.body.id}`)).toEqual({ revision: 1, document });

  await call("DELETE", path);
  expect(await save(2)).toMatchObject({ status: 404 });
  expect((await call("GET", `${path}/design`)).status).toBe(404);
  expect((await latest()).status).toBe(404);
});

test("版本历史：起名、列出、读内容、去名、退回", async () => {
  const { userId, base } = await setup("history");
  const call = client(userId);
  const file = await call("POST", `${base}/files`, { name: "首页" });
  const design = `${base}/files/${file.body.id}/design`;
  const versions = `${design}/versions`;
  const doc = (name: string) => ({
    schemaVersion: SCHEMA_VERSION,
    pages: [{ id: "p", name, artboards: [] }],
  });
  expect(await call("GET", versions)).toEqual({ status: 200, body: { versions: [], more: false } });
  await call("PUT", design, { revision: 0, document: doc("一") });
  const named = await call("POST", versions, { revision: 1, name: " 初稿 " });
  expect(named).toEqual({
    status: 201,
    body: {
      id: expect.any(String) as string,
      revision: 1,
      name: "初稿",
      savedAt: expect.any(String) as string,
      savedBy: "history",
      agent: false,
    },
  });
  expect(await call("POST", versions, { revision: 9, name: "x" })).toMatchObject({ status: 409 });
  expect(await call("POST", versions, { revision: 1, name: " " })).toMatchObject({ status: 400 });
  await call("PUT", design, { revision: 1, document: doc("二") });

  const one = `${versions}/${named.body.id}`;
  expect(await call("GET", one)).toEqual({
    status: 200,
    body: { revision: 1, document: doc("一") },
  });
  expect(await call("PATCH", one, { name: null })).toMatchObject({
    status: 200,
    body: { name: null },
  });
  expect(await call("POST", `${one}/restore`, { revision: 1 })).toMatchObject({ status: 409 });
  expect(await call("POST", `${one}/restore`, { revision: 2 })).toEqual({
    status: 200,
    body: { revision: 3 },
  });
  expect((await call("GET", design)).body).toEqual({ revision: 3, document: doc("一") });
  expect((await call("GET", versions)).body.versions).toMatchObject([
    { revision: 2 },
    { revision: 1 },
  ]);
  expect((await call("GET", `${versions}?before=2`)).body.versions).toHaveLength(1);
  expect((await call("GET", `${versions}?before=x`)).status).toBe(400);
});

test("编号、名称或请求体不合格返回 400", async () => {
  const { userId, base } = await setup("bad");
  const call = client(userId);
  expect((await call("POST", `${base}/projects`, { name: "  " })).status).toBe(400);
  expect((await call("POST", `${base}/projects`)).status).toBe(400);
  expect((await call("PATCH", `${base}/files/not-a-uuid`, { name: "x" })).status).toBe(400);
  expect((await call("POST", `${base}/files`, { name: "x", projectId: "1" })).status).toBe(400);
});
