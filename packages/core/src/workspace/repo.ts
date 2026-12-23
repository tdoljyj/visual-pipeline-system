import type { Executor, Transaction } from "@whimview/db";
import { memberships, workspaces } from "@whimview/db/schema/workspace";
import type { UserId, WorkspaceId } from "@whimview/shared";
import { and, eq, isNull } from "drizzle-orm";

export type Workspace = typeof workspaces.$inferSelect;

export async function insertWorkspace(
  tx: Transaction,
  values: typeof workspaces.$inferInsert,
): Promise<Workspace> {
  const [row] = await tx.insert(workspaces).values(values).returning();
  if (!row) throw new Error("insert workspaces 没有返回行");
  return row;
}

export async function insertMembership(
  tx: Transaction,
  values: typeof memberships.$inferInsert,
): Promise<void> {
  await tx.insert(memberships).values(values);
}

export async function findMembership(db: Executor, workspaceId: WorkspaceId, userId: UserId) {
  const [row] = await db
    .select({ role: memberships.role, seatType: memberships.seatType })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        eq(memberships.userId, userId),
        isNull(workspaces.deletedAt),
      ),
    );
  return row;
}
