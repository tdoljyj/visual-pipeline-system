import type { Database, Transaction } from "@whimview/db";
import { outboxEvents } from "@whimview/db/schema/kernel";
import { and, eq, isNull, lt, lte, sql } from "drizzle-orm";

export type OutboxEvent = typeof outboxEvents.$inferSelect;

/** 把事件交给订阅者。写库必须用传入的事务，才能和“已投递”标记一起提交。 */
export type Deliver = (tx: Transaction, event: OutboxEvent) => Promise<void>;

export interface DispatchResult {
  delivered: number;
  failed: number;
}

const MAX_BACKOFF_SECONDS = 3600;

/**
 * 逐条投递到期的事件。每条一个事务：取出时加行锁并跳过别人正在处理的，
 * 所以可以多个 worker 同时跑；投递失败只回滚这一条，按次数退避后重试。
 */
export async function dispatchOutbox(
  db: Database,
  deliver: Deliver,
  options: { limit?: number; onError?: (event: OutboxEvent, error: unknown) => void } = {},
): Promise<DispatchResult> {
  const result: DispatchResult = { delivered: 0, failed: 0 };
  for (let i = 0; i < (options.limit ?? 100); i++) {
    const outcome = await db.transaction(async (tx) => {
      const [event] = await tx
        .select()
        .from(outboxEvents)
        .where(and(isNull(outboxEvents.processedAt), lte(outboxEvents.availableAt, sql`now()`)))
        .orderBy(outboxEvents.availableAt, outboxEvents.id)
        .limit(1)
        .for("update", { skipLocked: true });
      if (!event) return null;

      const attempts = event.attempts + 1;
      try {
        await tx.transaction((savepoint) => deliver(savepoint, event));
      } catch (error) {
        const seconds = Math.min(5 * 2 ** event.attempts, MAX_BACKOFF_SECONDS);
        await tx
          .update(outboxEvents)
          .set({
            attempts,
            lastError: String(error).slice(0, 1000),
            availableAt: sql`now() + make_interval(secs => ${seconds})`,
          })
          .where(eq(outboxEvents.id, event.id));
        options.onError?.(event, error);
        return "failed";
      }
      await tx
        .update(outboxEvents)
        .set({ attempts, lastError: null, processedAt: sql`now()` })
        .where(eq(outboxEvents.id, event.id));
      return "delivered";
    });
    if (!outcome) break;
    result[outcome]++;
  }
  return result;
}

/** 清掉早已投递的事件；没投递成功的永远不删。 */
export async function purgeOutbox(db: Database, olderThanDays = 30): Promise<number> {
  const { rowCount } = await db
    .delete(outboxEvents)
    .where(lt(outboxEvents.processedAt, sql`now() - make_interval(days => ${olderThanDays})`));
  return rowCount ?? 0;
}
