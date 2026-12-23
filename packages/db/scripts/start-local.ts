import { fileURLToPath } from "node:url";
import { migrateDatabase } from "../src/migrate.ts";
import { startLocalPostgres } from "../src/testing/local-postgres.ts";

const dataDir = fileURLToPath(new URL("../../../.data/postgres", import.meta.url));
const server = await startLocalPostgres({ dataDir, port: 54329 });
await migrateDatabase(server.url);
console.log(`本地数据库已就绪：${server.url}\n按 Ctrl+C 停止。`);

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  void server.stop().finally(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// 让进程一直开着，直到收到停止信号。
setInterval(() => undefined, 1 << 30);
