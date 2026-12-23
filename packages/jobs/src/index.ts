import type { Transaction } from "@whimview/db";
import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss, type QueueOptions } from "pg-boss";
import type { z } from "zod";

export interface JobDefinition<Data extends object = object> {
  /** 小写英文，用点分层，例如 kernel.purge_outbox。上线后不改名。 */
  name: string;
  schema: z.ZodType<Data>;
  options?: QueueOptions;
}

export function defineJob<Data extends object>(job: JobDefinition<Data>): JobDefinition<Data> {
  return job;
}

export interface JobContext {
  id: string;
  /** 进程要退出或作业超时时触发，长作业应当据此尽快收尾。 */
  signal: AbortSignal;
}

export interface JobQueue {
  /** 建好队列并开始消费。同一作业可能重复执行，处理函数必须可以安全重跑。 */
  work<Data extends object>(
    job: JobDefinition<Data>,
    handler: (data: Data, context: JobContext) => Promise<void>,
  ): Promise<void>;
  /** 在业务事务里入队：业务回滚，作业也不存在。同一队列里 id 相同只入队一次。 */
  enqueue<Data extends object>(
    tx: Transaction,
    job: JobDefinition<Data>,
    data: Data,
    options?: { id?: string },
  ): Promise<void>;
  /** 按 cron（UTC）定时触发，多个 worker 也只触发一次。 */
  schedule<Data extends object>(job: JobDefinition<Data>, cron: string, data: Data): Promise<void>;
  /** 等手上的作业做完再停。 */
  stop(): Promise<void>;
}

/** 失败后重试 5 次，间隔翻倍。 */
const DEFAULTS: QueueOptions = { retryLimit: 5, retryDelay: 5, retryBackoff: true };

export async function startJobQueue(
  databaseUrl: string,
  options: { onError: (error: unknown) => void; pollSeconds?: number },
): Promise<JobQueue> {
  const boss = new PgBoss({ connectionString: databaseUrl, max: 5 });
  boss.on("error", options.onError);
  await boss.start();

  const ensured = new Map<string, Promise<void>>();
  const ensure = (job: Pick<JobDefinition, "name" | "options">) => {
    let ready = ensured.get(job.name);
    if (!ready) {
      const config = { ...DEFAULTS, ...job.options };
      // 队列已存在时 createQueue 什么都不改，所以再更新一次配置。
      ready = boss.createQueue(job.name, config).then(() => boss.updateQueue(job.name, config));
      ensured.set(job.name, ready);
      ready.catch(() => ensured.delete(job.name));
    }
    return ready;
  };

  return {
    async work(job, handler) {
      await ensure(job);
      const poll = { pollingIntervalSeconds: options.pollSeconds ?? 2 };
      await boss.work<object>(job.name, poll, async (batch) => {
        for (const { id, data, signal } of batch) {
          try {
            await handler(job.schema.parse(data), { id, signal });
          } catch (error) {
            options.onError(error);
            throw error;
          }
        }
      });
    },
    async enqueue(tx, job, data, { id } = {}) {
      await ensure(job);
      await boss.send(job.name, job.schema.parse(data), {
        ...(id && { id }),
        db: fromDrizzle(tx, sql),
      });
    },
    async schedule(job, cron, data) {
      await ensure(job);
      await boss.schedule(job.name, cron, job.schema.parse(data), { tz: "UTC" });
    },
    stop: () => boss.stop({ graceful: true, timeout: 30_000 }),
  };
}
