import { setTimeout as sleep } from "node:timers/promises";
import { purgeVersions } from "@whimview/core/design";
import { purgeExpiredSignIns } from "@whimview/core/identity";
import { dispatchOutbox, purgeOutbox } from "@whimview/core/kernel";
import { purgeTrash } from "@whimview/core/projects";
import { createDatabase } from "@whimview/db";
import { defineJob, startJobQueue } from "@whimview/jobs";
import type { Logger } from "pino";
import { z } from "zod";
import { fanOut, type Subscription } from "./subscriptions.ts";

const purgeOutboxJob = defineJob({ name: "kernel.purge_outbox", schema: z.object({}) });
const purgeSignInsJob = defineJob({ name: "identity.purge_expired", schema: z.object({}) });
const purgeVersionsJob = defineJob({ name: "design.purge_versions", schema: z.object({}) });
const purgeTrashJob = defineJob({ name: "projects.purge_trash", schema: z.object({}) });

export interface WorkerOptions {
  databaseUrl: string;
  logger: Logger;
  subscriptions: readonly Subscription[];
  pollSeconds?: number;
}

export async function startWorker(options: WorkerOptions): Promise<{ stop(): Promise<void> }> {
  const { logger, subscriptions, pollSeconds = 2 } = options;
  const handle = createDatabase(options.databaseUrl, {
    onError: (err) => logger.error({ err }, "数据库空闲连接断开"),
  });
  const queue = await startJobQueue(options.databaseUrl, {
    onError: (err) => logger.error({ err }, "作业出错"),
    pollSeconds,
  });

  await queue.work(purgeOutboxJob, async () => {
    logger.info({ deleted: await purgeOutbox(handle.db) }, "已清理旧事件");
  });
  await queue.schedule(purgeOutboxJob, "15 3 * * *", {});
  await queue.work(purgeSignInsJob, async () => {
    logger.info({ deleted: await purgeExpiredSignIns(handle.db) }, "已清理过期的登录记录");
  });
  await queue.schedule(purgeSignInsJob, "30 3 * * *", {});
  await queue.work(purgeTrashJob, async () => {
    logger.info({ deleted: await purgeTrash(handle.db) }, "已清理到期的回收站");
  });
  await queue.schedule(purgeTrashJob, "45 3 * * *", {});
  await queue.work(purgeVersionsJob, async () => {
    logger.info({ deleted: await purgeVersions(handle.db) }, "已清理到期的旧版本");
  });
  await queue.schedule(purgeVersionsJob, "0 4 * * *", {});
  for (const { job, handle: run } of subscriptions) {
    await queue.work(job, ({ payload }, { id }) => run(payload, { db: handle.db, eventId: id }));
  }

  const abort = new AbortController();
  const deliver = fanOut(queue, subscriptions);
  const loop = (async () => {
    while (!abort.signal.aborted) {
      let more = false;
      try {
        const { delivered } = await dispatchOutbox(handle.db, deliver, {
          onError: (event, err) => logger.error({ err, eventId: event.id }, "事件投递失败"),
        });
        more = delivered > 0;
      } catch (err) {
        logger.error({ err }, "读取事件失败，稍后重试");
      }
      // 还有积压就接着投，投空了再歇。
      if (!more) await sleep(pollSeconds * 1000, null, { signal: abort.signal }).catch(() => null);
    }
  })();

  logger.info({ subscriptions: subscriptions.length }, "worker 已启动");
  return {
    async stop() {
      abort.abort();
      await loop;
      await queue.stop();
      await handle.close();
      logger.info("worker 已停止");
    },
  };
}
