import type { Executor } from "@whimview/db";
import {
  AppError,
  type FileId,
  type ProjectId,
  type UserId,
  type WorkspaceId,
} from "@whimview/shared";
import { z } from "zod";
import { copyDesign, type Design, readDesign, readRevision, writeDesign } from "../design/index.ts";
import { authorize } from "../workspace/index.ts";
import * as repo from "./repo.ts";

const NAME_MAX = 120;
/** 一次最多列这么多文件，再多就靠搜索。 */
const LIST_MAX = 200;
export const TRASH_DAYS = 30;

const name = z
  .string()
  .trim()
  .min(1)
  .max(NAME_MAX)
  // 换行、制表和零字节都不该出现在名称里，零字节数据库也存不下。
  .regex(/^\P{Cc}*$/u, "Name can't contain control characters");
const projectId = z.uuid();

export const projectInput = z.object({ name });
export const projectPatch = z.object({ name, archived: z.boolean() }).partial();
export const fileInput = z.object({ name, projectId: projectId.nullable().default(null) });
export const filePatch = z.object({ name, projectId: projectId.nullable() }).partial();
export const fileCopyInput = z.object({ name });
/** 设计稿本身由 design 模块校验。 */
export const designInput = z.object({
  revision: z
    .int()
    .min(0)
    .max(2 ** 31 - 2),
  document: z.unknown(),
});
export type { Design };

/** 谁在哪个工作区里操作。 */
export interface Actor {
  workspaceId: WorkspaceId;
  userId: UserId;
}

const noProject = () => new AppError("not_found", "Project not found");
const noFile = () => new AppError("not_found", "File not found");

const canView = (db: Executor, a: Actor) => authorize(db, a.workspaceId, a.userId, "file.view");
const canEdit = (db: Executor, a: Actor) => authorize(db, a.workspaceId, a.userId, "file.edit");

export async function createProject(
  db: Executor,
  actor: Actor,
  input: z.output<typeof projectInput>,
): Promise<repo.Project> {
  await canEdit(db, actor);
  return repo.insertProject(db, {
    workspaceId: actor.workspaceId,
    name: input.name,
    createdBy: actor.userId,
  });
}

export async function changeProject(
  db: Executor,
  actor: Actor,
  id: ProjectId,
  { name, archived }: z.output<typeof projectPatch>,
): Promise<repo.Project> {
  await canEdit(db, actor);
  const row = await repo.updateProject(db, actor.workspaceId, id, {
    updatedAt: new Date(),
    ...(name !== undefined && { name }),
    ...(archived !== undefined && { archivedAt: archived ? new Date() : null }),
  });
  if (!row) throw noProject();
  return row;
}

export async function getProject(db: Executor, actor: Actor, id: ProjectId): Promise<repo.Project> {
  await canView(db, actor);
  const row = await repo.findProject(db, actor.workspaceId, id);
  if (!row) throw noProject();
  return row;
}

export async function listProjects(db: Executor, actor: Actor) {
  await canView(db, actor);
  return repo.selectProjects(db, actor.workspaceId);
}

/** 文件只能放进本工作区里没归档的项目。 */
async function targetProject(db: Executor, actor: Actor, id: string): Promise<ProjectId> {
  const project = await repo.findProject(db, actor.workspaceId, id as ProjectId);
  if (!project) throw noProject();
  if (project.archivedAt) throw new AppError("conflict", "Project is archived");
  return project.id;
}

export async function createFile(
  db: Executor,
  actor: Actor,
  input: z.output<typeof fileInput>,
): Promise<repo.File> {
  await canEdit(db, actor);
  return repo.insertFile(db, {
    workspaceId: actor.workspaceId,
    projectId: input.projectId === null ? null : await targetProject(db, actor, input.projectId),
    name: input.name,
    createdBy: actor.userId,
  });
}

/** 改名、移动；projectId 传 null 是移出项目。 */
export async function changeFile(
  db: Executor,
  actor: Actor,
  id: FileId,
  { name, projectId }: z.output<typeof filePatch>,
): Promise<repo.File> {
  await canEdit(db, actor);
  const target =
    typeof projectId === "string" ? await targetProject(db, actor, projectId) : projectId;
  const row = await repo.updateFile(db, actor.workspaceId, id, false, {
    updatedAt: new Date(),
    ...(name !== undefined && { name }),
    ...(target !== undefined && { projectId: target }),
  });
  if (!row) throw noFile();
  return row;
}

/** 复制出来的归操作的人；原项目已归档就放到项目外。 */
export async function copyFile(
  db: Executor,
  actor: Actor,
  id: FileId,
  { name }: z.output<typeof fileCopyInput>,
): Promise<repo.File> {
  await canEdit(db, actor);
  const source = await repo.findFile(db, actor.workspaceId, id);
  if (!source) throw noFile();
  const project =
    source.projectId && (await repo.findProject(db, actor.workspaceId, source.projectId));
  const { workspaceId } = actor;
  return db.transaction(async (tx) => {
    const copy = await repo.insertFile(tx, {
      workspaceId,
      projectId: project && !project.archivedAt ? project.id : null,
      name,
      createdBy: actor.userId,
    });
    await copyDesign(tx, { workspaceId, fileId: id }, { workspaceId, fileId: copy.id });
    return copy;
  });
}

export async function getDesign(db: Executor, actor: Actor, id: FileId): Promise<Design> {
  await canView(db, actor);
  if (!(await repo.findFile(db, actor.workspaceId, id))) throw noFile();
  return readDesign(db, { workspaceId: actor.workspaceId, fileId: id });
}

/** 只看编号，不读内容：画布隔几秒查一次别处有没有改过。 */
export async function getDesignRevision(db: Executor, actor: Actor, id: FileId): Promise<number> {
  await canView(db, actor);
  if (!(await repo.findFile(db, actor.workspaceId, id))) throw noFile();
  return readRevision(db, { workspaceId: actor.workspaceId, fileId: id });
}

/** 保存设计稿，返回新编号。别处先保存过就报 conflict。 */
export async function saveDesign(
  db: Executor,
  actor: Actor,
  id: FileId,
  { revision, document }: z.output<typeof designInput>,
): Promise<number> {
  await canEdit(db, actor);
  return db.transaction(async (tx) => {
    // 先占住文件这一行：回收站里的存不进去，同时来的两次保存也排成先后。
    const values = { updatedAt: new Date() };
    if (!(await repo.updateFile(tx, actor.workspaceId, id, false, values))) throw noFile();
    return writeDesign(tx, { workspaceId: actor.workspaceId, fileId: id }, { revision, document });
  });
}

export async function trashFile(db: Executor, actor: Actor, id: FileId): Promise<void> {
  await canEdit(db, actor);
  const values = { deletedAt: new Date() };
  if (!(await repo.updateFile(db, actor.workspaceId, id, false, values))) throw noFile();
}

export async function restoreFile(db: Executor, actor: Actor, id: FileId): Promise<repo.File> {
  await canEdit(db, actor);
  const row = await repo.updateFile(db, actor.workspaceId, id, true, { deletedAt: null });
  if (!row) throw noFile();
  return row;
}

/** 收藏是个人的，能看就能收藏。 */
export async function setFavorite(
  db: Executor,
  actor: Actor,
  id: FileId,
  favorite: boolean,
): Promise<void> {
  await canView(db, actor);
  if (!(await repo.findFile(db, actor.workspaceId, id))) throw noFile();
  const mark = { workspaceId: actor.workspaceId, userId: actor.userId, fileId: id };
  await (favorite ? repo.insertFavorite(db, mark) : repo.deleteFavorite(db, mark));
}

/** more 为真表示还有没列出来的。 */
export async function listFiles(
  db: Executor,
  actor: Actor,
  filter: Omit<repo.FileFilter, "limit">,
) {
  await canView(db, actor);
  const rows = await repo.selectFiles(db, actor.workspaceId, actor.userId, {
    ...filter,
    limit: LIST_MAX + 1,
  });
  return { files: rows.slice(0, LIST_MAX), more: rows.length > LIST_MAX };
}

/** 打开文件：编辑器网址里只有文件编号，由它找到工作区；顺带记进最近打开。 */
export async function openFile(db: Executor, userId: UserId, id: FileId): Promise<repo.File> {
  const workspaceId = await repo.findFileWorkspace(db, id);
  if (!workspaceId) throw noFile();
  await canView(db, { workspaceId, userId });
  const file = await repo.findFile(db, workspaceId, id);
  if (!file) throw noFile();
  await repo.upsertRecent(db, { workspaceId, userId, fileId: id }, new Date());
  return file;
}

/** 真正删掉在回收站放满 30 天的文件，由每日清理作业调用。 */
export function purgeTrash(db: Executor, now = new Date()): Promise<number> {
  return repo.deleteFilesTrashedBefore(db, new Date(now.getTime() - TRASH_DAYS * 86_400_000));
}
