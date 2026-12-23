import type { Transaction } from "@whimview/db";
import { users } from "@whimview/db/schema/identity";

export type User = typeof users.$inferSelect;

export async function insertUser(
  tx: Transaction,
  values: typeof users.$inferInsert,
): Promise<User> {
  const [row] = await tx.insert(users).values(values).returning();
  if (!row) throw new Error("insert users 没有返回行");
  return row;
}
