import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { z } from "zod";
import { defineJob, type JobQueue, startJobQueue } from "./index.ts";

let t: TestDatabase;
let queue: JobQueue;
const errors: unknown[] = [];
beforeAll(async () => {
  t = await createTestDatabase();
  queue = await startJobQueue(t.url, { onError: (e) => errors.push(e), pollSeconds: 0.5 });
});
afterAll(async () => {
  await queue.stop();
  await t.close();
});

const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 50 });

test("随业务事务入队：提交才执行，回滚就不存在", async () => {
  const job = defineJob({ name: "test.tx", schema: z.object({ n: z.number() }) });
  const seen: number[] = [];
  await expect(
    t.db.transaction(async (tx) => {
      await queue.enqueue(tx, job, { n: 1 });
      throw new Error("业务失败");
    }),
  ).rejects.toThrow("业务失败");
  await t.db.transaction((tx) => queue.enqueue(tx, job, { n: 2 }));
  await queue.work(job, async ({ n }) => void seen.push(n));
  await until(() => expect(seen).toEqual([2]));
}, 20_000);

test("失败会重试，并报告错误", async () => {
  const job = defineJob({
    name: "test.retry",
    schema: z.object({}),
    options: { retryLimit: 1, retryDelay: 0, retryBackoff: false },
  });
  let runs = 0;
  await queue.work(job, async () => {
    if (++runs === 1) throw new Error("第一次失败");
  });
  await t.db.transaction((tx) => queue.enqueue(tx, job, {}));
  await until(() => expect(runs).toBe(2));
  expect(errors.map(String)).toContain("Error: 第一次失败");
}, 20_000);

test("数据不合格，入队时就拒绝", async () => {
  const job = defineJob({ name: "test.schema", schema: z.object({ n: z.number() }) });
  await expect(
    t.db.transaction((tx) => queue.enqueue(tx, job, { n: "x" } as never)),
  ).rejects.toThrow();
});
