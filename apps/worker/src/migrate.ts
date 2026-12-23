import { fileURLToPath } from "node:url";
import { migrateDatabase } from "@whimview/db/migrate";
import { loadConfig } from "./config.ts";

// 发布时先跑它，成功了再换新版本。迁移文件在构建时拷到同一目录。
await migrateDatabase(
  loadConfig(process.env).DATABASE_URL,
  fileURLToPath(new URL("migrations", import.meta.url)),
);
console.log("迁移完成");
