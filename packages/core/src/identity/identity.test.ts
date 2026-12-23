import { sessions, signInAttempts, users, verifications } from "@whimview/db/schema/identity";
import { outboxEvents } from "@whimview/db/schema/kernel";
import { memberships, workspaces } from "@whimview/db/schema/workspace";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { newId, type UserId } from "@whimview/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { authorize } from "../workspace/index.ts";
import { allowSignInAttempt, purgeExpiredSignIns, registerUser } from "./index.ts";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

test("注册后有账号、个人工作区、所有者身份和两条事件", async () => {
  const { user, workspace } = await registerUser(t.db, {
    email: " Lin@example.com ",
    name: "林一",
  });
  expect(user).toMatchObject({ email: "Lin@example.com", region: "global", emailVerified: false });
  expect(workspace).toMatchObject({ kind: "personal", name: "林一", billingRegion: "global" });
  expect(workspace.slug).toMatch(/^w-[0-9a-f]{8}$/);
  expect(await authorize(t.db, workspace.id, user.id, "workspace.delete")).toEqual({
    role: "owner",
    seatType: "edit",
  });

  const events = await t.db.select().from(outboxEvents);
  expect(events.map((e) => e.type).toSorted()).toEqual([
    "identity.user_registered",
    "workspace.created",
  ]);
  expect(JSON.stringify(events)).not.toContain("example.com");
});

test("邮箱已注册：报冲突，什么都不留下", async () => {
  await registerUser(t.db, { email: "dup@example.com", name: "One" });
  const count = () => Promise.all([users, workspaces, outboxEvents].map((x) => t.db.$count(x)));
  const before = await count();
  await expect(registerUser(t.db, { email: "DUP@example.com", name: "Two" })).rejects.toMatchObject(
    { code: "conflict" },
  );
  expect(await count()).toEqual(before);
});

test("进工作区：外人和已删除的都答不存在，权限不够答禁止", async () => {
  const { user, workspace } = await registerUser(t.db, { email: "p@example.com", name: "Pat Lee" });
  expect(workspace.slug).toMatch(/^pat-lee-[0-9a-f]{8}$/);
  await expect(authorize(t.db, workspace.id, newId<UserId>(), "file.view")).rejects.toMatchObject({
    code: "not_found",
  });

  const mine = eq(memberships.workspaceId, workspace.id);
  await t.db.update(memberships).set({ role: "viewer" }).where(mine);
  await expect(authorize(t.db, workspace.id, user.id, "file.edit")).rejects.toMatchObject({
    code: "forbidden",
  });

  await t.db
    .update(workspaces)
    .set({ deletedAt: new Date() })
    .where(eq(workspaces.id, workspace.id));
  await expect(authorize(t.db, workspace.id, user.id, "file.view")).rejects.toMatchObject({
    code: "not_found",
  });
});

test("每日清理只删过期的会话、验证码和计数", async () => {
  const { user } = await registerUser(t.db, { email: "purge@example.com", name: "Purge" });
  const now = new Date("2030-01-01T00:00:00Z");
  const past = new Date(now.getTime() - 1000);
  const future = new Date(now.getTime() + 1000);
  for (const [name, expiresAt] of [
    ["old", past],
    ["new", future],
  ] as const) {
    await t.db.insert(sessions).values({ userId: user.id, token: name, expiresAt });
    await t.db.insert(verifications).values({ identifier: name, value: name, expiresAt });
    await allowSignInAttempt(t.db, name, new Date(expiresAt.getTime() - 15 * 60_000));
  }
  expect(await purgeExpiredSignIns(t.db, now)).toBe(3);
  expect(await t.db.select({ token: sessions.token }).from(sessions)).toEqual([{ token: "new" }]);
  expect(await t.db.$count(verifications)).toBe(1);
  expect(await t.db.$count(signInAttempts)).toBe(1);
});
