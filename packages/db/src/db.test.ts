import { newId, type UserId, type WorkspaceId } from "@whimview/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrateDatabase } from "./migrate.ts";
import { memberships, users, workspaces } from "./schema/index.ts";
import { createTestDatabase, type TestDatabase } from "./testing/index.ts";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

const user = (email: string) => ({ email, name: "测试", region: "global" as const });

// 建库再跑三遍全部迁移，机器忙时会超过默认的 5 秒。
test("迁移可以重复执行，也可以并发执行", async () => {
  const fresh = await createTestDatabase({ migrate: false });
  await Promise.all([migrateDatabase(fresh.url), migrateDatabase(fresh.url)]);
  await migrateDatabase(fresh.url);
  const { rows } = await fresh.db.execute(sql`select count(*)::int as n from users`);
  expect(rows).toEqual([{ n: 0 }]);
  await fresh.close();
}, 30_000);

test("邮箱不分大小写唯一，注销后可重新注册", async () => {
  const [first] = await t.db.insert(users).values(user("a@example.com")).returning();
  await expect(t.db.insert(users).values(user("A@Example.com"))).rejects.toThrow();
  await t.db
    .update(users)
    .set({ deletedAt: new Date() })
    .where(sql`id = ${first?.id}`);
  await t.db.insert(users).values(user("A@example.com"));
});

test("库里拒绝未知地区", async () => {
  await expect(
    t.db.execute(sql`insert into users (id, email, name, region)
      values (${newId()}, 'r@example.com', 'x', 'mars')`),
  ).rejects.toThrow();
});

test("一个工作区只能有一个所有者", async () => {
  const [a, b] = [newId<UserId>(), newId<UserId>()];
  const workspaceId = newId<WorkspaceId>();
  await t.db.insert(users).values([
    { id: a, ...user("o1@example.com") },
    { id: b, ...user("o2@example.com") },
  ]);
  await t.db
    .insert(workspaces)
    .values({ id: workspaceId, name: "w", slug: "w", kind: "team", billingRegion: "global" });
  const owner = { workspaceId, role: "owner" as const, seatType: "edit" as const };
  await t.db.insert(memberships).values({ ...owner, userId: a });
  await expect(t.db.insert(memberships).values({ ...owner, userId: b })).rejects.toThrow();
});
