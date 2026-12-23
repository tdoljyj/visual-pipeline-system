import type { EventDefinition, OutboxEvent } from "@whimview/core/kernel";
import type { Database, Transaction } from "@whimview/db";
import { defineJob, type JobDefinition, type JobQueue } from "@whimview/jobs";
import { z } from "zod";

interface EventContext {
  db: Database;
  eventId: string;
}

export interface Subscription {
  eventType: string;
  job: JobDefinition<{ payload?: unknown }>;
  handle: (payload: unknown, context: EventContext) => Promise<void>;
}

/**
 * 订阅一个领域事件。每个订阅者有自己的队列，一个失败重试不影响别的。
 * 处理函数可能重复执行，用 eventId 去重。
 */
export function subscribe<Payload>(
  event: EventDefinition<Payload>,
  subscriber: string,
  handle: (payload: Payload, context: EventContext) => Promise<void>,
): Subscription {
  return {
    eventType: event.type,
    job: defineJob({
      name: `event/${event.type}/${subscriber}`,
      schema: z.object({ payload: z.unknown() }),
    }),
    handle: (payload, context) => handle(event.schema.parse(payload), context),
  };
}

/** 把一条事件分发到它所有订阅者的队列，和“已投递”标记同一个事务。 */
export function fanOut(queue: JobQueue, subscriptions: readonly Subscription[]) {
  return async (tx: Transaction, event: OutboxEvent): Promise<void> => {
    for (const { eventType, job } of subscriptions) {
      if (eventType !== event.type) continue;
      await queue.enqueue(tx, job, { payload: event.payload }, { id: event.id });
    }
  };
}

/** 全部订阅。P1 起由通知、额度等模块加进来。 */
export const subscriptions: readonly Subscription[] = [];
