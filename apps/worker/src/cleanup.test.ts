import { registerUser } from "@whimview/core/identity";
import { outboxEvents } from "@whimview/db/schema/kernel";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { isNull, sql } from "drizzle-orm";
import { pino } from "pino";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runCleanup } from "./cleanup.ts";

const logger = pino({ level: "silent" });
let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.close());

test("新事件标成已投递但留着，过了保留期才删", async () => {
  await registerUser(t.db, { email: "w@example.com", name: "W" });
  await runCleanup(t.db, logger);
  expect(await t.db.$count(outboxEvents, isNull(outboxEvents.processedAt))).toBe(0);
  expect(await t.db.$count(outboxEvents)).toBeGreaterThan(0);

  await t.db.update(outboxEvents).set({ processedAt: sql`now() - interval '31 days'` });
  await runCleanup(t.db, logger);
  expect(await t.db.$count(outboxEvents)).toBe(0);
});

test("一项失败，后面的照做，最后报出是哪一项", async () => {
  const done: string[] = [];
  const run = runCleanup(t.db, logger, [
    ["甲", () => Promise.reject(new Error("坏了"))],
    ["乙", async () => done.push("乙")],
  ]);
  await expect(run).rejects.toThrow("清理失败：甲");
  expect(done).toEqual(["乙"]);
});
