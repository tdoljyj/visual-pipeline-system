import type { FileId, UserId, VersionId, WorkspaceId } from "@whimview/shared";
import { isNull } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, time, timestamps } from "./columns.ts";
import { users } from "./identity.ts";
import { files } from "./projects.ts";

/** 这一稿是谁存的，是不是由他连接的 Agent 存的。账号删了就只剩内容。 */
const author = () => ({
  savedBy: uuid("saved_by")
    .$type<UserId>()
    .references(() => users.id, { onDelete: "set null" }),
  byAgent: boolean("by_agent").notNull().default(false),
});

/** 每个文件一份设计稿。没有行表示还没画过。 */
export const documents = pgTable(
  "documents",
  {
    fileId: uuid("file_id").primaryKey().$type<FileId>(),
    workspaceId: uuid("workspace_id").notNull().$type<WorkspaceId>(),
    /** 每保存一次加一。保存时要报出改之前的编号，对不上说明别处先保存了。 */
    revision: integer("revision").notNull(),
    content: jsonb("content").notNull().$type<unknown>(),
    ...author(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "documents_file_fk",
      columns: [t.workspaceId, t.fileId],
      foreignColumns: [files.workspaceId, files.id],
    }).onDelete("cascade"),
  ],
);

/** 设计稿以前的样子。没有名字的是自动留的，到期清理；起了名字的一直留着。 */
export const documentVersions = pgTable(
  "document_versions",
  {
    id: primaryId<VersionId>(),
    workspaceId: uuid("workspace_id").notNull().$type<WorkspaceId>(),
    fileId: uuid("file_id").notNull().$type<FileId>(),
    /** 当时设计稿的编号。 */
    revision: integer("revision").notNull(),
    content: jsonb("content").notNull().$type<unknown>(),
    name: text("name"),
    ...author(),
    /** 这一稿当时存下的时间。 */
    savedAt: time("saved_at").notNull(),
    /** 留成版本的时间，到期按它算。 */
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("document_versions_revision_key").on(t.fileId, t.revision),
    index("document_versions_purge_idx").on(t.createdAt).where(isNull(t.name)),
    foreignKey({
      name: "document_versions_file_fk",
      columns: [t.workspaceId, t.fileId],
      foreignColumns: [files.workspaceId, files.id],
    }).onDelete("cascade"),
  ],
);
