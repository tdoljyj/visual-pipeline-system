import { registerUser, userRegistered } from "@whimview/core/identity";
import { outboxEvents } from "@whimview/db/schema/kernel";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { isNull } from "drizzle-orm";
import { pino } from "pino";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { loadConfig } from "./config.ts";
import { subscribe } from "./subscriptions.ts";
import { startWorker } from "./worker.ts";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

test("注册一个用户，两个订阅者各收到一次；一个先失败也不影响另一个", async () => {
  const seen: string[] = [];
  let failures = 0;
  const worker = await startWorker({
    databaseUrl: t.url,
    logger: pino({ level: "silent" }),
    pollSeconds: 0.5,
    subscriptions: [
      subscribe(userRegistered, "a", async ({ userId }) => void seen.push(`a:${userId}`)),
      subscribe(userRegistered, "b", async ({ userId }) => {
        if (failures++ === 0) throw new Error("第一次失败");
        seen.push(`b:${userId}`);
      }),
    ],
  });
  const { user } = await registerUser(t.db, { email: "w@example.com", name: "W" });
  await vi.waitFor(() => expect(seen.toSorted()).toEqual([`a:${user.id}`, `b:${user.id}`]), {
    timeout: 40_000,
    interval: 100,
  });
  expect(await t.db.$count(outboxEvents, isNull(outboxEvents.processedAt))).toBe(0);
  await worker.stop();
}, 60_000);

test("配置有误时列出问题，但不泄露变量的值", () => {
  const load = () => loadConfig({ DATABASE_URL: "mysql://u:secret@h/db", LOG_LEVEL: "loud" });
  expect(load).toThrow(/DATABASE_URL[\s\S]*LOG_LEVEL/);
  expect(load).not.toThrow(/secret/);
});
