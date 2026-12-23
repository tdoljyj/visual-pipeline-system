import type { Executor } from "@whimview/db";
import { documents } from "@whimview/db/schema/design";
import { type DesignDocument, InvalidDocument, parseDocument } from "@whimview/design-model";
import { AppError } from "@whimview/shared";
import { and, eq, sql } from "drizzle-orm";
import { type Author, type FileRef, keepBeforeSave } from "./versions.ts";

export {
  type Author,
  type FileRef,
  keepNow,
  listVersions,
  nameCurrent,
  purgeVersions,
  readVersion,
  renameVersion,
  VERSION_DAYS,
  type VersionRow,
} from "./versions.ts";

export interface Design {
  /** 0 表示还没保存过。 */
  revision: number;
  document: DesignDocument | null;
}

const one = ({ workspaceId, fileId }: FileRef) =>
  and(eq(documents.workspaceId, workspaceId), eq(documents.fileId, fileId));

export async function readDesign(db: Executor, ref: FileRef): Promise<Design> {
  const [row] = await db.select().from(documents).where(one(ref));
  return row
    ? { revision: row.revision, document: parseDocument(row.content) }
    : { revision: 0, document: null };
}

export async function readRevision(db: Executor, ref: FileRef): Promise<number> {
  const [row] = await db.select({ revision: documents.revision }).from(documents).where(one(ref));
  return row?.revision ?? 0;
}

function check(input: unknown): DesignDocument {
  try {
    return parseDocument(input);
  } catch (cause) {
    if (cause instanceof InvalidDocument) {
      throw new AppError("invalid_request", `document: ${cause.message}`, { cause });
    }
    throw cause;
  }
}

/**
 * revision 是改之前的编号；别处先保存过就报 conflict，不覆盖。返回新编号。
 * 覆盖前按需把上一稿留成版本，所以要在事务里调用，并先占住文件那一行。
 */
export async function writeDesign(
  db: Executor,
  ref: FileRef,
  { revision, document }: { revision: number; document: unknown },
  author: Author,
): Promise<number> {
  const content = check(document);
  if (revision > 0) await keepBeforeSave(db, ref, revision, author);
  const [row] =
    revision === 0
      ? await db
          .insert(documents)
          .values({ ...ref, ...author, revision: 1, content })
          .onConflictDoNothing()
          .returning({ revision: documents.revision })
      : await db
          .update(documents)
          .set({
            ...author,
            content,
            revision: sql`${documents.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(and(one(ref), eq(documents.revision, revision)))
          .returning({ revision: documents.revision });
  if (!row) throw new AppError("conflict", "The design was changed somewhere else");
  return row.revision;
}

/** 只复制现在这一稿，版本历史不带过去。 */
export async function copyDesign(
  db: Executor,
  from: FileRef,
  to: FileRef,
  author: Author,
): Promise<void> {
  const [row] = await db.select({ content: documents.content }).from(documents).where(one(from));
  if (row)
    await db.insert(documents).values({ ...to, ...author, revision: 1, content: row.content });
}
