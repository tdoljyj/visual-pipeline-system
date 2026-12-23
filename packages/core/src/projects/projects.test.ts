import { files } from "@whimview/db/schema/projects";
import { memberships, workspaces } from "@whimview/db/schema/workspace";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { type FileId, newId, type ProjectId } from "@whimview/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { registerUser } from "../identity/index.ts";
import { findPersonalWorkspace, findWorkspaceBySlug } from "../workspace/index.ts";
import * as api from "./index.ts";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

let count = 0;
async function person() {
  count += 1;
  const { user, workspace } = await registerUser(t.db, {
    email: `p${count}@example.com`,
    name: `p${count}`,
  });
  return { workspaceId: workspace.id, userId: user.id, slug: workspace.slug };
}

const file = (actor: api.Actor, name: string, projectId: ProjectId | null = null) =>
  api.createFile(t.db, actor, { name, projectId });
const names = async (actor: api.Actor, filter: Parameters<typeof api.listFiles>[2]) =>
  (await api.listFiles(t.db, actor, filter)).files.map((f) => f.name);

test("项目：创建、改名、归档，文件数不算回收站里的", async () => {
  const me = await person();
  const project = await api.createProject(t.db, me, { name: "官网" });
  const home = await file(me, "首页", project.id);
  const about = await file(me, "关于", project.id);
  await api.trashFile(t.db, me, home.id);
  await api.changeProject(t.db, me, project.id, { name: "新官网" });
  expect(await api.listProjects(t.db, me)).toMatchObject([
    { name: "新官网", archivedAt: null, fileCount: 1 },
  ]);
  await api.changeProject(t.db, me, project.id, { archived: true });
  await expect(file(me, "放不进去", project.id)).rejects.toMatchObject({ code: "conflict" });
  // 归档不动里面的文件；复制出来的落到项目外。
  const kept = await api.listFiles(t.db, me, { view: "all", projectId: project.id });
  expect(kept.files).toMatchObject([{ name: "关于", projectName: "新官网" }]);
  const copy = await api.copyFile(t.db, me, about.id, { name: "关于 2" });
  expect(copy).toMatchObject({ projectId: null, createdBy: me.userId });
  const back = await api.changeProject(t.db, me, project.id, { archived: false });
  expect(back).toMatchObject({ name: "新官网", archivedAt: null });
});

test("文件：改名、移动、移出、复制", async () => {
  const me = await person();
  const { id: projectId } = await api.createProject(t.db, me, { name: "p" });
  const a = await file(me, "a");
  const moved = await api.changeFile(t.db, me, a.id, { projectId });
  expect(moved).toMatchObject({ name: "a", projectId });
  expect(await api.copyFile(t.db, me, a.id, { name: "b" })).toMatchObject({ projectId });
  const renamed = await api.changeFile(t.db, me, a.id, { name: "c" });
  expect(renamed).toMatchObject({ name: "c", projectId });
  const out = await api.changeFile(t.db, me, a.id, { projectId: null });
  expect(out).toMatchObject({ name: "c", projectId: null });
  // 什么都没传也不出错。
  expect(await api.changeFile(t.db, me, a.id, {})).toMatchObject({ name: "c" });
});

test("列表：最近打开、我的、别人的、收藏、搜索", async () => {
  const me = await person();
  const guest = { workspaceId: me.workspaceId, userId: (await person()).userId };
  await t.db.insert(memberships).values({ ...guest, role: "editor", seatType: "edit" });
  const a = await file(me, "Alpha 100%");
  const b = await file(me, "beta");
  await file(guest, "guest_1");
  for (const { id } of [b, a, b]) await api.openFile(t.db, me.userId, id);
  await api.setFavorite(t.db, me, a.id, true);
  await api.setFavorite(t.db, me, a.id, true);
  expect(await names(me, { view: "recent" })).toEqual(["beta", "Alpha 100%"]);
  expect((await names(me, { view: "mine" })).sort()).toEqual(["Alpha 100%", "beta"]);
  expect(await names(me, { view: "shared" })).toEqual(["guest_1"]);
  expect(await names(me, { view: "favorites" })).toEqual(["Alpha 100%"]);
  // 收藏和最近打开各人是各人的。
  expect(await names(guest, { view: "favorites" })).toEqual([]);
  expect(await names(guest, { view: "recent" })).toEqual([]);
  expect(await names(me, { view: "all", query: "ALPHA" })).toEqual(["Alpha 100%"]);
  // % 和 _ 按普通字符找。
  expect(await names(me, { view: "all", query: "%" })).toEqual(["Alpha 100%"]);
  expect(await names(me, { view: "all", query: "_" })).toEqual(["guest_1"]);
  await api.setFavorite(t.db, me, a.id, false);
  expect(await names(me, { view: "favorites" })).toEqual([]);
});

test("一次最多列 200 个，还有剩的会说明", async () => {
  const me = await person();
  const row = { workspaceId: me.workspaceId, name: "x", createdBy: me.userId };
  await t.db.insert(files).values(Array.from({ length: 200 }, () => row));
  expect((await api.listFiles(t.db, me, { view: "all" })).more).toBe(false);
  await t.db.insert(files).values(row);
  const { files: rows, more } = await api.listFiles(t.db, me, { view: "all" });
  expect([rows.length, more]).toEqual([200, true]);
});

test("回收站：进出、不能再编辑、满 30 天才清除", async () => {
  const me = await person();
  const [a, b] = [await file(me, "a"), await file(me, "b")];
  await api.setFavorite(t.db, me, a.id, true);
  await api.trashFile(t.db, me, a.id);
  expect(await names(me, { view: "all" })).toEqual(["b"]);
  expect(await names(me, { view: "favorites" })).toEqual([]);
  expect(await names(me, { view: "trash" })).toEqual(["a"]);
  for (const act of [
    () => api.trashFile(t.db, me, a.id),
    () => api.changeFile(t.db, me, a.id, { name: "x" }),
    () => api.copyFile(t.db, me, a.id, { name: "x" }),
    () => api.openFile(t.db, me.userId, a.id),
    () => api.restoreFile(t.db, me, b.id),
  ]) {
    await expect(act()).rejects.toMatchObject({ code: "not_found" });
  }
  await api.restoreFile(t.db, me, a.id);
  expect(await names(me, { view: "favorites" })).toEqual(["a"]);

  await api.trashFile(t.db, me, a.id);
  const [row] = await t.db.select().from(files).where(eq(files.id, a.id));
  const due = (row?.deletedAt?.getTime() ?? 0) + api.TRASH_DAYS * 86_400_000;
  await api.purgeTrash(t.db, new Date(due - 1));
  expect(await names(me, { view: "trash" })).toEqual(["a"]);
  await api.purgeTrash(t.db, new Date(due + 1000));
  expect(await names(me, { view: "trash" })).toEqual([]);
  expect(await names(me, { view: "all" })).toEqual(["b"]);
});

test("越权：外人一律看到不存在，只读成员不能改", async () => {
  const me = await person();
  const stranger = await person();
  const project = await api.createProject(t.db, me, { name: "p" });
  const a = await file(me, "a");
  const theirs = await file(stranger, "theirs");

  const attempts = (actor: api.Actor) => ({
    edit: [
      () => api.createProject(t.db, actor, { name: "x" }),
      () => api.changeProject(t.db, actor, project.id, { name: "x" }),
      () => file(actor, "x"),
      () => api.changeFile(t.db, actor, a.id, { name: "x" }),
      () => api.copyFile(t.db, actor, a.id, { name: "x" }),
      () => api.trashFile(t.db, actor, a.id),
      () => api.restoreFile(t.db, actor, a.id),
    ],
    view: [
      () => api.listProjects(t.db, actor),
      () => api.getProject(t.db, actor, project.id),
      () => api.listFiles(t.db, actor, { view: "all" }),
      () => api.setFavorite(t.db, actor, a.id, true),
      () => api.openFile(t.db, actor.userId, a.id),
    ],
  });

  const outside = attempts({ workspaceId: me.workspaceId, userId: stranger.userId });
  for (const act of [...outside.edit, ...outside.view]) {
    await expect(act()).rejects.toMatchObject({ code: "not_found" });
  }
  // 用自己的工作区去够别人的文件和项目，也够不着。
  for (const act of [
    () => api.getProject(t.db, stranger, project.id),
    () => api.changeProject(t.db, stranger, project.id, { name: "x" }),
    () => api.changeFile(t.db, stranger, a.id, { name: "x" }),
    () => api.changeFile(t.db, stranger, theirs.id, { projectId: project.id }),
    () => api.copyFile(t.db, stranger, a.id, { name: "x" }),
    () => api.trashFile(t.db, stranger, a.id),
    () => api.setFavorite(t.db, stranger, a.id, true),
    () => file(stranger, "x", project.id),
  ]) {
    await expect(act()).rejects.toMatchObject({ code: "not_found" });
  }
  // 就算代码漏查，数据库也不让文件挂到别的工作区的项目下。
  await expect(
    t.db.update(files).set({ projectId: project.id }).where(eq(files.id, theirs.id)),
  ).rejects.toThrow();

  const viewer = { workspaceId: me.workspaceId, userId: (await person()).userId };
  await t.db.insert(memberships).values({ ...viewer, role: "viewer", seatType: "view" });
  const readonly = attempts(viewer);
  for (const act of readonly.edit) await expect(act()).rejects.toMatchObject({ code: "forbidden" });
  for (const act of readonly.view) await act();
});

test("按短名找工作区只认成员；删工作区连内容一起删", async () => {
  const me = await person();
  const stranger = await person();
  expect(await findPersonalWorkspace(t.db, me.userId)).toMatchObject({ id: me.workspaceId });
  expect(await findWorkspaceBySlug(t.db, me.slug, me.userId)).toMatchObject({ role: "owner" });
  expect(await findWorkspaceBySlug(t.db, me.slug, stranger.userId)).toBeUndefined();
  const project = await api.createProject(t.db, me, { name: "p" });
  const a = await file(me, "a", project.id);
  await api.setFavorite(t.db, me, a.id, true);
  await t.db.delete(workspaces).where(eq(workspaces.id, me.workspaceId));
  expect(await t.db.$count(files, eq(files.id, a.id))).toBe(0);
  await expect(api.openFile(t.db, me.userId, newId<FileId>())).rejects.toMatchObject({
    code: "not_found",
  });
});

test("名称去掉首尾空格，不收空名、超长和控制字符", () => {
  expect(api.fileInput.parse({ name: " 首页 " })).toEqual({ name: "首页", projectId: null });
  for (const name of ["", "  ", "a\u0000b", "a\nb", "x".repeat(121)]) {
    expect(api.fileInput.safeParse({ name }).success).toBe(false);
  }
});
