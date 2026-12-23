import type { FileId, WorkspaceId } from "@whimview/shared";
import { foreignKey, integer, jsonb, pgTable, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columns.ts";
import { files } from "./projects.ts";

/** 每个文件一份设计稿。没有行表示还没画过。 */
export const documents = pgTable(
  "documents",
  {
    fileId: uuid("file_id").primaryKey().$type<FileId>(),
    workspaceId: uuid("workspace_id").notNull().$type<WorkspaceId>(),
    /** 每保存一次加一。保存时要报出改之前的编号，对不上说明别处先保存了。 */
    revision: integer("revision").notNull(),
    content: jsonb("content").notNull().$type<unknown>(),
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
