import type { EventId, WorkspaceId } from "@whimview/shared";
import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, time } from "./columns.ts";

/** 领域事件和业务数据写在同一个事务里，再由 worker 投递。 */
export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: primaryId<EventId>(),
    type: text("type").notNull(),
    /** 不设外键：工作区真正删除后，事件仍要能投递。 */
    workspaceId: uuid("workspace_id").$type<WorkspaceId>(),
    payload: jsonb("payload").notNull(),
    occurredAt: time("occurred_at").notNull().defaultNow(),
    availableAt: time("available_at").notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    processedAt: time("processed_at"),
  },
  (t) => [
    index("outbox_events_pending_idx")
      .on(t.availableAt)
      .where(sql`${t.processedAt} is null`),
    index("outbox_events_processed_idx")
      .on(t.processedAt)
      .where(sql`${t.processedAt} is not null`),
  ],
);
