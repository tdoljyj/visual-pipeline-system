import type { Executor } from "@whimview/db";
import { favorites, files, projects, recents } from "@whimview/db/schema/projects";
import type { FileId, ProjectId, UserId, WorkspaceId } from "@whimview/shared";
import {
  and,
  desc,
  eq,
  getTableColumns,
  ilike,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

export type Project = typeof projects.$inferSelect;
export type File = typeof files.$inferSelect;

const inProject = (workspaceId: WorkspaceId, id: ProjectId) =>
  and(eq(projects.workspaceId, workspaceId), eq(projects.id, id));

const inFile = (workspaceId: WorkspaceId, id: FileId) =>
  and(eq(files.workspaceId, workspaceId), eq(files.id, id));

export async function insertProject(
  db: Executor,
  values: typeof projects.$inferInsert,
): Promise<Project> {
  const [row] = await db.insert(projects).values(values).returning();
  if (!row) throw new Error("insert projects 没有返回行");
  return row;
}

export async function updateProject(
  db: Executor,
  workspaceId: WorkspaceId,
  id: ProjectId,
  values: Partial<Pick<Project, "name" | "archivedAt" | "updatedAt">>,
) {
  const [row] = await db.update(projects).set(values).where(inProject(workspaceId, id)).returning();
  return row;
}

export async function findProject(db: Executor, workspaceId: WorkspaceId, id: ProjectId) {
  const [row] = await db.select().from(projects).where(inProject(workspaceId, id));
  return row;
}

export const selectProjects = (db: Executor, workspaceId: WorkspaceId) =>
  db
    .select({
      ...getTableColumns(projects),
      fileCount: sql<number>`count(${files.id})::int`,
    })
    .from(projects)
    .leftJoin(
      files,
      and(
        eq(files.workspaceId, projects.workspaceId),
        eq(files.projectId, projects.id),
        isNull(files.deletedAt),
      ),
    )
    .where(eq(projects.workspaceId, workspaceId))
    .groupBy(projects.id)
    .orderBy(desc(projects.createdAt));

export async function insertFile(db: Executor, values: typeof files.$inferInsert): Promise<File> {
  const [row] = await db.insert(files).values(values).returning();
  if (!row) throw new Error("insert files 没有返回行");
  return row;
}

/** trashed 说明要改的是回收站里的还是正常的文件；对不上就当不存在。 */
export async function updateFile(
  db: Executor,
  workspaceId: WorkspaceId,
  id: FileId,
  trashed: boolean,
  values: Partial<Pick<File, "name" | "projectId" | "deletedAt" | "updatedAt">>,
) {
  const [row] = await db
    .update(files)
    .set(values)
    .where(
      and(inFile(workspaceId, id), trashed ? isNotNull(files.deletedAt) : isNull(files.deletedAt)),
    )
    .returning();
  return row;
}

export async function findFile(db: Executor, workspaceId: WorkspaceId, id: FileId) {
  const [row] = await db
    .select()
    .from(files)
    .where(and(inFile(workspaceId, id), isNull(files.deletedAt)));
  return row;
}

/** 只用来由文件找到工作区，查到后必须再过 authorize。 */
export async function findFileWorkspace(db: Executor, id: FileId) {
  const [row] = await db
    .select({ workspaceId: files.workspaceId })
    .from(files)
    .where(eq(files.id, id));
  return row?.workspaceId;
}

export type FileView = "recent" | "mine" | "shared" | "favorites" | "all" | "trash";

export interface FileFilter {
  view: FileView;
  projectId?: ProjectId;
  /** 按名称搜索，不分大小写。 */
  query?: string;
  limit: number;
}

const order: Record<FileView, SQL> = {
  recent: desc(recents.openedAt),
  mine: desc(files.updatedAt),
  shared: desc(files.updatedAt),
  favorites: desc(favorites.createdAt),
  all: desc(files.updatedAt),
  trash: desc(files.deletedAt),
};

export function selectFiles(
  db: Executor,
  workspaceId: WorkspaceId,
  userId: UserId,
  { view, projectId, query, limit }: FileFilter,
) {
  const where: Record<FileView, SQL | undefined> = {
    recent: isNotNull(recents.fileId),
    mine: eq(files.createdBy, userId),
    // 作者账号已删的也算别人的。
    shared: or(ne(files.createdBy, userId), isNull(files.createdBy)),
    favorites: isNotNull(favorites.fileId),
    all: undefined,
    trash: undefined,
  };
  return db
    .select({
      id: files.id,
      name: files.name,
      projectId: files.projectId,
      projectName: projects.name,
      updatedAt: files.updatedAt,
      deletedAt: files.deletedAt,
      favorite: sql<boolean>`${favorites.fileId} is not null`,
    })
    .from(files)
    .leftJoin(
      projects,
      and(eq(projects.workspaceId, files.workspaceId), eq(projects.id, files.projectId)),
    )
    .leftJoin(favorites, and(eq(favorites.fileId, files.id), eq(favorites.userId, userId)))
    .leftJoin(recents, and(eq(recents.fileId, files.id), eq(recents.userId, userId)))
    .where(
      and(
        eq(files.workspaceId, workspaceId),
        view === "trash" ? isNotNull(files.deletedAt) : isNull(files.deletedAt),
        where[view],
        projectId ? eq(files.projectId, projectId) : undefined,
        // % 和 _ 是通配符，用户输入的要当普通字符。
        query ? ilike(files.name, `%${query.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
      ),
    )
    .orderBy(order[view], desc(files.id))
    .limit(limit);
}

interface Mark {
  workspaceId: WorkspaceId;
  userId: UserId;
  fileId: FileId;
}

export async function insertFavorite(db: Executor, mark: Mark): Promise<void> {
  await db.insert(favorites).values(mark).onConflictDoNothing();
}

export async function deleteFavorite(db: Executor, mark: Mark): Promise<void> {
  await db
    .delete(favorites)
    .where(
      and(
        eq(favorites.workspaceId, mark.workspaceId),
        eq(favorites.userId, mark.userId),
        eq(favorites.fileId, mark.fileId),
      ),
    );
}

export async function upsertRecent(db: Executor, mark: Mark, openedAt: Date): Promise<void> {
  await db
    .insert(recents)
    .values({ ...mark, openedAt })
    .onConflictDoUpdate({ target: [recents.userId, recents.fileId], set: { openedAt } });
}

export async function deleteFilesTrashedBefore(db: Executor, time: Date): Promise<number> {
  return (await db.delete(files).where(lt(files.deletedAt, time))).rowCount ?? 0;
}
