import { pino } from "pino";
import { loadConfig } from "./config.ts";
import { subscriptions } from "./subscriptions.ts";
import { startWorker } from "./worker.ts";

const config = loadConfig(process.env);
const logger = pino({ level: config.LOG_LEVEL, base: { service: "worker" } });
const worker = await startWorker({ databaseUrl: config.DATABASE_URL, logger, subscriptions });

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    worker.stop().then(
      () => process.exit(0),
      (err: unknown) => {
        logger.error({ err }, "停止时出错");
        process.exit(1);
      },
    );
  });
}
