import { REGIONS, type UserId, type WorkspaceId } from "@whimview/shared";
import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, softDelete, timestamps } from "./columns.ts";
import { users } from "./identity.ts";

export const WORKSPACE_KINDS = ["personal", "team"] as const;
export const ROLES = ["owner", "admin", "editor", "viewer"] as const;
export const SEAT_TYPES = ["edit", "view"] as const;

export const workspaces = pgTable(
  "workspaces",
  {
    id: primaryId<WorkspaceId>(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    kind: text("kind", { enum: WORKSPACE_KINDS }).notNull(),
    /** 计费地区，创建时取创建者的地区；产生过付费订阅后锁定。 */
    billingRegion: text("billing_region", { enum: REGIONS }).notNull(),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    uniqueIndex("workspaces_slug_key").on(t.slug),
    check("workspaces_kind_check", sql`${t.kind} in ('personal', 'team')`),
    check("workspaces_billing_region_check", sql`${t.billingRegion} in ('global', 'cn')`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .$type<WorkspaceId>()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .$type<UserId>()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull(),
    seatType: text("seat_type", { enum: SEAT_TYPES }).notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("memberships_user_id_idx").on(t.userId),
    // 每个工作区只有一个所有者。
    uniqueIndex("memberships_owner_key")
      .on(t.workspaceId)
      .where(sql`${t.role} = 'owner'`),
    check("memberships_role_check", sql`${t.role} in ('owner', 'admin', 'editor', 'viewer')`),
    check("memberships_seat_type_check", sql`${t.seatType} in ('edit', 'view')`),
  ],
);
