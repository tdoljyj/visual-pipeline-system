import { createDatabase } from "@whimview/db";
import { pino } from "pino";
import { z } from "zod";
import { runCleanup } from "./cleanup.ts";

const Env = z.object({
  /** 线上才有；本机和测试直接用 DATABASE_URL。 */
  HYPERDRIVE: z.object({ connectionString: z.string() }).optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).catch("info"),
});

export default {
  /** 由 wrangler.jsonc 里的定时触发。 */
  async scheduled(_controller: unknown, bindings: unknown): Promise<void> {
    const env = Env.parse(bindings);
    const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
    if (!url) throw new Error("没有配置数据库：要绑定 HYPERDRIVE，或设置 DATABASE_URL");
    const logger = pino({ level: env.LOG_LEVEL, base: { service: "worker" } });
    const database = createDatabase(url, {
      max: 1,
      onError: (err) => logger.error({ err }, "数据库连接断开"),
    });
    try {
      await runCleanup(database.db, logger);
    } finally {
      await database.close();
    }
  },
};
