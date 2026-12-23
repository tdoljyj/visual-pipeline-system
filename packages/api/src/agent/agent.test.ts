import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { registerUser } from "@whimview/core/identity";
import { getDesign, listDesignVersions, saveDesign } from "@whimview/core/projects";
import { artboards } from "@whimview/design-model";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import type { FileId, UserId } from "@whimview/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createAgentApi } from "./index.ts";

const BASE = "https://whimview.test";
const MISSING = "00000000-0000-4000-8000-000000000000";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

async function setup(name: string) {
  const { user, workspace } = await registerUser(t.db, { email: `${name}@example.com`, name });
  return { userId: user.id, actor: { userId: user.id, workspaceId: workspace.id } };
}

/** 用真的 MCP 客户端连上，只是不走网络。 */
async function connect(userId: UserId) {
  const onError = vi.fn();
  const handle = createAgentApi({ db: () => t.db, baseUrl: BASE, onError });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
      fetch: (url, init) => handle(new Request(url, init), userId),
    }),
  );
  const raw = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    const [content] = result.content;
    if (content?.type !== "text") throw new Error("没有文字结果");
    return { failed: result.isError === true, text: content.text };
  };
  return {
    client,
    onError,
    call: async <T>(name: string, args: Record<string, unknown>) => {
      const { failed, text } = await raw(name, args);
      if (failed) throw new Error(text);
      return JSON.parse(text) as T;
    },
    refusal: async (name: string, args: Record<string, unknown>) => {
      const { failed, text } = await raw(name, args);
      expect(failed).toBe(true);
      return text;
    },
  };
}

interface Added {
  artboardId: string;
  url: string;
}
interface Layer {
  id: string;
  type: string;
  children?: Layer[];
}

test("列出工具，并说明元素格式", async () => {
  const { client } = await connect((await setup("tools")).userId);
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "add_artboard",
    "create_file",
    "edit_design",
    "list_files",
    "read_design",
  ]);
  expect(tools.find((tool) => tool.name === "add_artboard")?.description).toContain("Layer format");
  expect(client.getInstructions()).toContain("design canvas");
});

test("新建文件、放两屏、读回、修改", async () => {
  const { userId, actor } = await setup("flow");
  const { call, onError } = await connect(userId);
  const file = await call<{ id: string; url: string }>("create_file", { name: "登录" });
  expect(file.url).toBe(`${BASE}/design/${file.id}`);
  expect(await call("list_files", { query: "登" })).toMatchObject({
    files: [{ id: file.id, name: "登录", project: null, url: file.url }],
    more: false,
  });
  expect(await call("list_files", { query: "没有" })).toEqual({ files: [], more: false });
  expect(await call("read_design", { fileId: file.id })).toEqual({ url: file.url, artboards: [] });

  const first = await call<Added>("add_artboard", {
    fileId: file.id,
    name: "登录页",
    device: "mobile",
    children: [
      {
        type: "frame",
        name: "卡片",
        width: 300,
        height: 200,
        children: [{ type: "text", text: "欢迎", width: 100, height: 24 }],
      },
      { type: "button", text: "登录", x: 20, y: 300, width: 200, height: 44, fill: "#2563eb" },
    ],
  });
  expect(first.url).toBe(file.url);
  await call("add_artboard", { fileId: file.id, name: "首页", children: [] });

  const { document } = await getDesign(t.db, actor, file.id as FileId);
  const [a, b] = artboards(document!);
  expect(a).toMatchObject({ id: first.artboardId, width: 390, height: 844, fill: "#ffffff" });
  expect(b).toMatchObject({ device: "desktop", width: 1440, height: 900 });
  expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width);
  // 没写的字段补了默认值。
  expect(a!.children[1]).toMatchObject({ name: "登录", align: "center", opacity: 1 });

  const read = () =>
    call<{ name: string; children: Layer[] }>("read_design", {
      fileId: file.id,
      artboardId: first.artboardId,
    });
  const [card, button] = (await read()).children;
  // 读出来时省掉默认值。
  expect(button).toEqual({
    id: button!.id,
    type: "button",
    name: "登录",
    text: "登录",
    x: 20,
    y: 300,
    width: 200,
    height: 44,
    fill: "#2563eb",
  });

  const edits = [
    { action: "update", id: first.artboardId, fields: { name: "登录（新）" } },
    { action: "update", id: button!.id, fields: { text: "继续", radius: 8 } },
    { action: "move", id: button!.id, parentId: card!.id },
    { action: "remove", id: card!.children![0]!.id },
    {
      action: "insert",
      parentId: first.artboardId,
      index: 0,
      node: { type: "icon", icon: "search", width: 24, height: 24 },
    },
  ];
  expect(await call("edit_design", { fileId: file.id, edits })).toEqual({
    applied: 5,
    url: file.url,
  });
  expect(await read()).toMatchObject({
    name: "登录（新）",
    children: [
      { type: "icon", icon: "search" },
      { id: card!.id, children: [{ id: button!.id, text: "继续", radius: 8 }] },
    ],
  });
  expect(onError).not.toHaveBeenCalled();
});

test("写错了说清楚哪里错，整批都不生效", async () => {
  const { userId, actor } = await setup("wrong");
  const { call, refusal, onError } = await connect(userId);
  const { id: fileId } = await call<{ id: string }>("create_file", { name: "f" });
  const add = (children: unknown[], more = {}) =>
    refusal("add_artboard", { fileId, name: "a", children, ...more });
  const text = { type: "text", text: "x", width: 10, height: 10 };

  expect(await add([{ ...text, colour: "#000000" }])).toMatch(/children\.0: unknown field colour/);
  expect(await add([{ ...text, color: "red" }])).toContain("children.0.color");
  expect(await add([{ type: "div" }])).toContain("children.0.type");
  expect(await add([{ ...text, children: [] }])).toContain("only a frame can have children");
  expect(await add([], { device: "custom" })).toContain("needs width and height");
  expect((await getDesign(t.db, actor, fileId as FileId)).revision).toBe(0);

  const { artboardId } = await call<Added>("add_artboard", { fileId, name: "a", children: [text] });
  const edit = (...edits: unknown[]) => refusal("edit_design", { fileId, edits });
  const rename = { action: "update", id: artboardId, fields: { name: "改了" } };
  expect(await edit(rename, { action: "remove", id: "nope" })).toContain("nope");
  expect(await edit(rename, { action: "update", id: artboardId, fields: { color: "x" } })).toMatch(
    /edits\.1: unknown field color/,
  );
  expect(await edit({ action: "update", id: artboardId, fields: { width: "宽" } })).toContain(
    "width",
  );
  const { document, revision } = await getDesign(t.db, actor, fileId as FileId);
  expect(revision).toBe(1);
  expect(artboards(document!)[0]?.name).toBe("a");
  expect(onError).not.toHaveBeenCalled();
});

test("拿不到别人的文件", async () => {
  const owner = await connect((await setup("owner")).userId);
  const { id: fileId } = await owner.call<{ id: string }>("create_file", { name: "私有" });
  const stranger = await connect((await setup("stranger")).userId);
  expect(await stranger.call("list_files", {})).toEqual({ files: [], more: false });
  const missing = await stranger.refusal("read_design", { fileId: MISSING });
  expect(await stranger.refusal("read_design", { fileId })).toBe(missing);
  expect(await stranger.refusal("add_artboard", { fileId, name: "a", children: [] })).toBe(missing);
  const edits = [{ action: "remove", id: "x" }];
  expect(await stranger.refusal("edit_design", { fileId, edits })).toBe(missing);
});

test("同时改也不会互相盖掉", async () => {
  const { userId, actor } = await setup("race");
  const { call } = await connect(userId);
  const { id: fileId } = await call<{ id: string }>("create_file", { name: "f" });
  await Promise.all(
    ["a", "b", "c"].map((name) => call("add_artboard", { fileId, name, children: [] })),
  );
  const { document, revision } = await getDesign(t.db, actor, fileId as FileId);
  expect(
    artboards(document!)
      .map((a) => a.name)
      .sort(),
  ).toEqual(["a", "b", "c"]);
  // 用户拿着旧稿来存，会被告知有冲突，不会盖掉 Agent 的改动。
  await expect(
    saveDesign(t.db, actor, fileId as FileId, { revision: revision - 1, document }),
  ).rejects.toMatchObject({ code: "conflict" });
});

test("用户和 Agent 轮着改，换手前的样子都留了版本", async () => {
  const { userId, actor } = await setup("history");
  const { call } = await connect(userId);
  const { id } = await call<{ id: string }>("create_file", { name: "f" });
  const fileId = id as FileId;
  await call("add_artboard", { fileId, name: "a", children: [] });
  const { document, revision } = await getDesign(t.db, actor, fileId);
  await saveDesign(t.db, actor, fileId, { revision, document });
  await call("add_artboard", { fileId, name: "b", children: [] });
  const { versions } = await listDesignVersions(t.db, actor, fileId, {});
  expect(versions.map((v) => [v.revision, v.byAgent])).toEqual([
    [revision + 1, false],
    [revision, true],
  ]);
});

test("自动布局：随内容和填满可以不写宽高，画板也能用", async () => {
  const { userId } = await setup("layout");
  const { call } = await connect(userId);
  const file = await call<{ id: string }>("create_file", { name: "列表" });
  const added = await call<Added>("add_artboard", {
    fileId: file.id,
    name: "列表页",
    device: "mobile",
    layout: "column",
    paddingX: 20,
    paddingY: 20,
    gap: 10,
    children: [
      {
        type: "frame",
        name: "卡片",
        sizeX: "fill",
        sizeY: "hug",
        layout: "column",
        paddingY: 12,
        children: [{ type: "text", text: "标题", sizeX: "fill", height: 24 }],
      },
      { type: "button", text: "更多", sizeX: "fill", height: 40 },
    ],
  });
  const { children } = await call<{ children: Layer[] }>("read_design", {
    fileId: file.id,
    artboardId: added.artboardId,
  });
  expect(children).toMatchObject([
    { x: 20, y: 20, width: 350, height: 48, children: [{ y: 12, width: 350 }] },
    { x: 20, y: 78, width: 350, height: 40 },
  ]);
});
