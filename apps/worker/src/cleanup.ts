import { purgeVersions } from "@whimview/core/design";
import { purgeExpiredSignIns } from "@whimview/core/identity";
import { dispatchOutbox, purgeOutbox } from "@whimview/core/kernel";
import { purgeTrash } from "@whimview/core/projects";
import type { Database } from "@whimview/db";
import type { Logger } from "pino";

type Step = readonly [name: string, run: (db: Database) => Promise<number>];

const steps: readonly Step[] = [
  ["没有订阅者的事件", settleEvents],
  ["旧事件", (db) => purgeOutbox(db)],
  ["过期的登录记录", (db) => purgeExpiredSignIns(db)],
  ["到期的回收站", (db) => purgeTrash(db)],
  ["到期的旧版本", (db) => purgeVersions(db)],
];

/** 逐项清理。一项失败不影响后面的；最后仍然报错，让平台把这次记成失败。 */
export async function runCleanup(
  db: Database,
  logger: Logger,
  plan: readonly Step[] = steps,
): Promise<void> {
  const failed: string[] = [];
  for (const [name, run] of plan) {
    try {
      logger.info({ name, count: await run(db) }, "清理完成");
    } catch (err) {
      failed.push(name);
      logger.error({ err, name }, "清理失败");
    }
  }
  if (failed.length > 0) throw new Error(`清理失败：${failed.join("、")}`);
}

/**
 * 现在还没有模块订阅事件，标成已投递，旧事件才清得掉。
 * 有了第一个订阅者，投递要改成及时的（Cloudflare Queues），不能再等每天这一次。
 */
async function settleEvents(db: Database): Promise<number> {
  let total = 0;
  for (;;) {
    const { delivered } = await dispatchOutbox(db, async () => undefined);
    if (delivered === 0) return total;
    total += delivered;
  }
}
