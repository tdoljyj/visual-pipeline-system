import { outboxEvents } from "@whimview/db/schema/kernel";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { defineEvent, dispatchOutbox, type OutboxEvent, publish, purgeOutbox } from "./index.ts";

const happened = defineEvent("test.happened", z.object({ n: z.number() }));

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
beforeEach(() => t.db.delete(outboxEvents));
afterAll(() => t.close());

const emit = (n: number) => t.db.transaction((tx) => publish(tx, happened, { n }));
const n = (event: OutboxEvent) => (event.payload as { n: number }).n;

test("业务事务回滚，事件也不存在", async () => {
  await expect(
    t.db.transaction(async (tx) => {
      await publish(tx, happened, { n: 1 });
      throw new Error("业务失败");
    }),
  ).rejects.toThrow("业务失败");
  expect(await t.db.$count(outboxEvents)).toBe(0);
});

test("多个投递者同时跑，每条事件只投递一次", async () => {
  for (let i = 0; i < 20; i++) await emit(i);
  const seen: number[] = [];
  const deliver = async (_: unknown, event: OutboxEvent) => void seen.push(n(event));
  const results = await Promise.all([1, 2, 3].map(() => dispatchOutbox(t.db, deliver)));
  expect(seen.toSorted((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  expect(results.reduce((sum, r) => sum + r.delivered, 0)).toBe(20);
});

test("投递失败：写入回滚、留下原因、退避后重试，不挡别的事件", async () => {
  await emit(1);
  await emit(2);
  const errors: unknown[] = [];
  const result = await dispatchOutbox(
    t.db,
    async (tx, event) => {
      if (n(event) !== 1) return;
      await publish(tx, happened, { n: 99 });
      throw new Error("订阅者挂了");
    },
    { onError: (_, error) => errors.push(error) },
  );
  expect(result).toEqual({ delivered: 1, failed: 1 });
  expect(errors).toHaveLength(1);

  const rows = await t.db.select().from(outboxEvents);
  expect(rows.map(n).toSorted()).toEqual([1, 2]);
  const failed = rows.find((row) => n(row) === 1);
  expect(failed).toMatchObject({ attempts: 1, processedAt: null });
  expect(failed?.lastError).toContain("订阅者挂了");
  expect(failed?.availableAt.getTime()).toBeGreaterThan(Date.now());

  // 没到重试时间不会再取；到了就能成功。
  expect(await dispatchOutbox(t.db, async () => undefined)).toEqual({ delivered: 0, failed: 0 });
  await t.db.update(outboxEvents).set({ availableAt: sql`now()` });
  expect(await dispatchOutbox(t.db, async () => undefined)).toEqual({ delivered: 1, failed: 0 });
});

test("只清理早已投递的事件", async () => {
  for (const i of [1, 2, 3]) await emit(i);
  const old = sql`now() - interval '31 days'`;
  const where = (i: number) => eq(sql`(${outboxEvents.payload}->>'n')::int`, i);
  await t.db.update(outboxEvents).set({ processedAt: old }).where(where(1));
  await t.db
    .update(outboxEvents)
    .set({ processedAt: sql`now()` })
    .where(where(2));
  await t.db.update(outboxEvents).set({ occurredAt: old }).where(where(3));
  expect(await purgeOutbox(t.db)).toBe(1);
  expect((await t.db.select().from(outboxEvents)).map(n).toSorted()).toEqual([2, 3]);
});
