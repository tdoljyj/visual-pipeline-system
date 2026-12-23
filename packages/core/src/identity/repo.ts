import type { Executor, Transaction } from "@whimview/db";
import { users } from "@whimview/db/schema/identity";
import type { UserId } from "@whimview/shared";
import { inArray } from "drizzle-orm";

export type User = typeof users.$inferSelect;

export async function insertUser(
  tx: Transaction,
  values: typeof users.$inferInsert,
): Promise<User> {
  const [row] = await tx.insert(users).values(values).returning();
  if (!row) throw new Error("insert users 没有返回行");
  return row;
}

/** 按账号查显示名。删掉的账号不在结果里。 */
export async function userNames(
  db: Executor,
  ids: readonly UserId[],
): Promise<Map<UserId, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...new Set(ids)]));
  return new Map(rows.map((row) => [row.id, row.name]));
}
