import { documents, documentVersions } from "@whimview/db/schema/design";
import { files } from "@whimview/db/schema/projects";
import { memberships, workspaces } from "@whimview/db/schema/workspace";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { SCHEMA_VERSION } from "@whimview/design-model";
import { type FileId, newId, type ProjectId, type VersionId } from "@whimview/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { purgeVersions, VERSION_DAYS } from "../design/index.ts";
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

const save = (actor: api.Actor, id: FileId, revision: number, name: string, byAgent = false) =>
  api.saveDesign(
    t.db,
    actor,
    id,
    {
      revision,
      document: { schemaVersion: SCHEMA_VERSION, pages: [{ id: "p", name, artboards: [] }] },
    },
    { byAgent },
  );
const kept = async (actor: api.Actor, id: FileId) =>
  (await api.listDesignVersions(t.db, actor, id, {})).versions.map((v) => v.revision);

test("自动留版本：第一次覆盖、隔 10 分钟、换人或换成 Agent 之前", async () => {
  const me = await person();
  const { id } = await file(me, "a");
  /** 把现在这一稿的保存时间往前拨。 */
  const age = (minutes: number) =>
    t.db
      .update(documents)
      .set({ updatedAt: new Date(Date.now() - minutes * 60_000) })
      .where(eq(documents.fileId, id));

  await save(me, id, 0, "1");
  expect(await kept(me, id)).toEqual([]);
  await save(me, id, 1, "2");
  expect(await kept(me, id)).toEqual([1]);
  // 刚留过，接着改就不留。
  await save(me, id, 2, "3");
  expect(await kept(me, id)).toEqual([1]);
  // 停了 10 分钟再动手。
  await age(11);
  await save(me, id, 3, "4");
  expect(await kept(me, id)).toEqual([3, 1]);
  // 一直没停，但离上次留的那稿已经超过 10 分钟。
  await save(me, id, 4, "5");
  expect(await kept(me, id)).toEqual([4, 3, 1]);
  await save(me, id, 5, "6");
  expect(await kept(me, id)).toEqual([4, 3, 1]);
  // 换成 Agent，再换回来。
  await save(me, id, 6, "7", true);
  await save(me, id, 7, "8");
  expect((await kept(me, id)).slice(0, 2)).toEqual([7, 6]);
  // 换人。
  const mate = { workspaceId: me.workspaceId, userId: (await person()).userId };
  await t.db.insert(memberships).values({ ...mate, role: "editor", seatType: "edit" });
  await save(mate, id, 8, "9");
  expect((await kept(me, id))[0]).toBe(8);
  // 编号对不上的保存不留版本。
  await expect(save(me, id, 3, "x")).rejects.toMatchObject({ code: "conflict" });
  expect((await kept(me, id))[0]).toBe(8);
  // 复制出来的文件没有历史。
  const copy = await api.copyFile(t.db, me, id, { name: "b" });
  expect(await kept(me, copy.id)).toEqual([]);
});

test("版本：起名、改名、退回；没起名的满 30 天才清除", async () => {
  const me = await person();
  const { id } = await file(me, "a");
  await save(me, id, 0, "一");
  const first = await api.nameDesignVersion(t.db, me, id, { revision: 1, name: "初稿" });
  expect(first).toMatchObject({ revision: 1, name: "初稿", byAgent: false });
  await expect(
    api.nameDesignVersion(t.db, me, id, { revision: 5, name: "x" }),
  ).rejects.toMatchObject({ code: "conflict" });
  expect(await api.renameDesignVersion(t.db, me, id, first.id, { name: "定稿" })).toMatchObject({
    name: "定稿",
  });

  // 退回前先留住现在的；退回去的是新的一稿。
  await save(me, id, 1, "二");
  const restore = (revision: number, version = first.id) =>
    api.restoreDesignVersion(t.db, me, id, version, { revision });
  await expect(restore(1)).rejects.toMatchObject({ code: "conflict" });
  await expect(restore(2, newId<VersionId>())).rejects.toMatchObject({ code: "not_found" });
  expect(await restore(2)).toBe(3);
  expect(await api.getDesign(t.db, me, id)).toMatchObject({
    revision: 3,
    document: { pages: [{ name: "一" }] },
  });
  expect(await kept(me, id)).toEqual([2, 1]);

  const later = (days: number) => new Date(Date.now() + days * 86_400_000);
  await purgeVersions(t.db, later(VERSION_DAYS - 1));
  expect(await kept(me, id)).toEqual([2, 1]);
  await purgeVersions(t.db, later(VERSION_DAYS + 1));
  expect(await kept(me, id)).toEqual([1]);
  // 很早以前的版本去掉名字，从现在起再留 30 天。
  await t.db
    .update(documentVersions)
    .set({ createdAt: later(-100) })
    .where(eq(documentVersions.id, first.id));
  await api.renameDesignVersion(t.db, me, id, first.id, { name: null });
  await purgeVersions(t.db);
  expect(await kept(me, id)).toEqual([1]);
});

test("越权：外人一律看到不存在，只读成员不能改", async () => {
  const me = await person();
  const stranger = await person();
  const project = await api.createProject(t.db, me, { name: "p" });
  const a = await file(me, "a");
  const theirs = await file(stranger, "theirs");
  await save(me, a.id, 0, "一");
  const { id: version } = await api.nameDesignVersion(t.db, me, a.id, { revision: 1, name: "v" });

  const attempts = (actor: api.Actor) => ({
    edit: [
      () => api.createProject(t.db, actor, { name: "x" }),
      () => api.changeProject(t.db, actor, project.id, { name: "x" }),
      () => file(actor, "x"),
      () => api.changeFile(t.db, actor, a.id, { name: "x" }),
      () => api.copyFile(t.db, actor, a.id, { name: "x" }),
      () => api.trashFile(t.db, actor, a.id),
      () => api.restoreFile(t.db, actor, a.id),
      () => api.nameDesignVersion(t.db, actor, a.id, { revision: 1, name: "x" }),
      () => api.renameDesignVersion(t.db, actor, a.id, version, { name: "x" }),
      () => api.restoreDesignVersion(t.db, actor, a.id, version, { revision: 1 }),
    ],
    view: [
      () => api.listDesignVersions(t.db, actor, a.id, {}),
      () => api.getDesignVersion(t.db, actor, a.id, version),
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
    () => api.getDesignVersion(t.db, stranger, theirs.id, version),
    () => api.renameDesignVersion(t.db, stranger, theirs.id, version, { name: "x" }),
    () => api.restoreDesignVersion(t.db, stranger, theirs.id, version, { revision: 0 }),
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
