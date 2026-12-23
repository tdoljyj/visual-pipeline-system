import type { FileId, ProjectId, UserId, WorkspaceId } from "@whimview/shared";
import { foreignKey, index, pgTable, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";
import { primaryId, softDelete, time, timestamps } from "./columns.ts";
import { users } from "./identity.ts";
import { workspaces } from "./workspace.ts";

const workspaceId = () =>
  uuid("workspace_id")
    .notNull()
    .$type<WorkspaceId>()
    .references(() => workspaces.id, { onDelete: "cascade" });

/** 建它的人。账号删掉后内容还属于工作区，只是没了作者。 */
const createdBy = () =>
  uuid("created_by")
    .$type<UserId>()
    .references(() => users.id, { onDelete: "set null" });

export const projects = pgTable(
  "projects",
  {
    id: primaryId<ProjectId>(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    createdBy: createdBy(),
    /** 项目只归档、不删除，里面的文件照常能打开。 */
    archivedAt: time("archived_at"),
    ...timestamps,
  },
  (t) => [
    // 给 files 的复合外键用，顺带当按工作区查的索引。
    unique("projects_workspace_id_id_key").on(t.workspaceId, t.id),
  ],
);

export const files = pgTable(
  "files",
  {
    id: primaryId<FileId>(),
    workspaceId: workspaceId(),
    /** 空表示没归进任何项目。 */
    projectId: uuid("project_id").$type<ProjectId>(),
    name: text("name").notNull(),
    createdBy: createdBy(),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    unique("files_workspace_id_id_key").on(t.workspaceId, t.id),
    // 带上工作区一起引用：文件进不了别的工作区的项目。
    foreignKey({
      name: "files_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [projects.workspaceId, projects.id],
    }),
    index("files_workspace_id_updated_at_idx").on(t.workspaceId, t.updatedAt),
    index("files_project_id_idx").on(t.projectId),
    index("files_deleted_at_idx").on(t.deletedAt),
  ],
);

const mark = {
  userId: () =>
    uuid("user_id")
      .notNull()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
  fileId: () => uuid("file_id").notNull().$type<FileId>(),
};

export const favorites = pgTable(
  "favorites",
  {
    workspaceId: workspaceId(),
    userId: mark.userId(),
    fileId: mark.fileId(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.fileId] }),
    foreignKey({
      name: "favorites_file_fk",
      columns: [t.workspaceId, t.fileId],
      foreignColumns: [files.workspaceId, files.id],
    }).onDelete("cascade"),
    index("favorites_file_id_idx").on(t.fileId),
  ],
);

export const recents = pgTable(
  "recents",
  {
    workspaceId: workspaceId(),
    userId: mark.userId(),
    fileId: mark.fileId(),
    openedAt: time("opened_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.fileId] }),
    foreignKey({
      name: "recents_file_fk",
      columns: [t.workspaceId, t.fileId],
      foreignColumns: [files.workspaceId, files.id],
    }).onDelete("cascade"),
    index("recents_file_id_idx").on(t.fileId),
  ],
);
