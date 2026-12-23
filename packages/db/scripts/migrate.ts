import { migrateDatabase } from "../src/migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("缺少 DATABASE_URL，参考仓库根目录的 .env.example");
await migrateDatabase(url);
console.log("迁移完成");
