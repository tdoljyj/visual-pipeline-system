import type { Executor } from "@whimview/db";
import { documents, documentVersions } from "@whimview/db/schema/design";
import { type DesignDocument, parseDocument } from "@whimview/design-model";
import {
  AppError,
  type FileId,
  newId,
  type UserId,
  type VersionId,
  type WorkspaceId,
} from "@whimview/shared";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";

/** 哪个工作区的哪个文件。权限和文件是否还在，由调用方（projects 模块）先查好。 */
export interface FileRef {
  workspaceId: WorkspaceId;
  fileId: FileId;
}

/** 谁存的，是不是由他连接的 Agent 存的。 */
export interface Author {
  savedBy: UserId;
  byAgent: boolean;
}

/** 列表里要的字段，不带内容。 */
const summary = {
  id: documentVersions.id,
  revision: documentVersions.revision,
  name: documentVersions.name,
  savedBy: documentVersions.savedBy,
  byAgent: documentVersions.byAgent,
  savedAt: documentVersions.savedAt,
};
export type VersionRow = Pick<typeof documentVersions.$inferSelect, keyof typeof summary>;

/** 一直在改时，隔这么久留一版；停下这么久再动手，也先把停下时的样子留住。 */
const EVERY_MS = 10 * 60_000;
export const VERSION_DAYS = 30;

const inFile = ({ workspaceId, fileId }: FileRef) =>
  and(eq(documentVersions.workspaceId, workspaceId), eq(documentVersions.fileId, fileId));
const one = (ref: FileRef, id: VersionId) => and(inFile(ref), eq(documentVersions.id, id));
const current = ({ workspaceId, fileId }: FileRef, revision: number) =>
  and(
    eq(documents.workspaceId, workspaceId),
    eq(documents.fileId, fileId),
    eq(documents.revision, revision),
  );

const missing = () => new AppError("not_found", "Version not found");

/** 把现在这一稿留成版本，已经留过就不动。内容在数据库里直接搬，不经过这里。 */
async function keep(db: Executor, ref: FileRef, revision: number): Promise<void> {
  await db
    .insert(documentVersions)
    .select(
      db
        .select({
          id: sql<VersionId>`${newId()}::uuid`.as("id"),
          workspaceId: documents.workspaceId,
          fileId: documents.fileId,
          revision: documents.revision,
          content: documents.content,
          name: sql<string | null>`null::text`.as("name"),
          savedBy: documents.savedBy,
          byAgent: documents.byAgent,
          savedAt: sql<Date>`${documents.updatedAt}`.as("saved_at"),
          createdAt: sql<Date>`now()`.as("created_at"),
        })
        .from(documents)
        .where(current(ref, revision)),
    )
    .onConflictDoNothing();
}

/** 不管隔了多久，现在这一稿一定留住。编号对不上说明别处刚改过。 */
export async function keepNow(db: Executor, ref: FileRef, revision: number): Promise<void> {
  const [row] = await db
    .select({ revision: documents.revision })
    .from(documents)
    .where(current(ref, revision));
  if (!row) throw new AppError("conflict", "The design was changed somewhere else");
  await keep(db, ref, revision);
}

/** 覆盖之前看要不要留住上一稿。编号对不上就什么都不做，由保存那一步报冲突。 */
export async function keepBeforeSave(
  db: Executor,
  ref: FileRef,
  revision: number,
  next: Author,
): Promise<void> {
  const [last] = await db
    .select({
      savedAt: documents.updatedAt,
      savedBy: documents.savedBy,
      byAgent: documents.byAgent,
    })
    .from(documents)
    .where(current(ref, revision));
  if (!last) return;
  const [kept] = await db
    .select({ savedAt: documentVersions.savedAt })
    .from(documentVersions)
    .where(inFile(ref))
    .orderBy(desc(documentVersions.revision))
    .limit(1);
  const due =
    !kept ||
    last.savedBy !== next.savedBy ||
    last.byAgent !== next.byAgent ||
    Date.now() - last.savedAt.getTime() >= EVERY_MS ||
    last.savedAt.getTime() - kept.savedAt.getTime() >= EVERY_MS;
  if (due) await keep(db, ref, revision);
}

/** 从新到旧。before 是上一页最后一条的编号。 */
export function listVersions(
  db: Executor,
  ref: FileRef,
  { before, limit }: { before?: number | undefined; limit: number },
): Promise<VersionRow[]> {
  return db
    .select(summary)
    .from(documentVersions)
    .where(and(inFile(ref), before ? lt(documentVersions.revision, before) : undefined))
    .orderBy(desc(documentVersions.revision))
    .limit(limit);
}

export async function readVersion(
  db: Executor,
  ref: FileRef,
  id: VersionId,
): Promise<{ revision: number; document: DesignDocument }> {
  const [row] = await db
    .select({ revision: documentVersions.revision, content: documentVersions.content })
    .from(documentVersions)
    .where(one(ref, id));
  if (!row) throw missing();
  return { revision: row.revision, document: parseDocument(row.content) };
}

/** 给现在这一稿留一版并起名。 */
export async function nameCurrent(
  db: Executor,
  ref: FileRef,
  { revision, name }: { revision: number; name: string },
): Promise<VersionRow> {
  await keepNow(db, ref, revision);
  const [row] = await db
    .update(documentVersions)
    .set({ name })
    .where(and(inFile(ref), eq(documentVersions.revision, revision)))
    .returning(summary);
  if (!row) throw missing();
  return row;
}

/** 名字传 null 就变回自动留的，从现在起重新算到期。 */
export async function renameVersion(
  db: Executor,
  ref: FileRef,
  id: VersionId,
  name: string | null,
): Promise<VersionRow> {
  const [row] = await db
    .update(documentVersions)
    .set({ name, ...(name === null && { createdAt: new Date() }) })
    .where(one(ref, id))
    .returning(summary);
  if (!row) throw missing();
  return row;
}

/** 删掉到期的自动版本，返回删了几个。 */
export async function purgeVersions(db: Executor, now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - VERSION_DAYS * 86_400_000);
  const { rowCount } = await db
    .delete(documentVersions)
    .where(and(isNull(documentVersions.name), lt(documentVersions.createdAt, before)));
  return rowCount ?? 0;
}
