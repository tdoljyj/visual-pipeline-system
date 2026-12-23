import { createApi } from "@whimview/api";
import { createDatabase, type DatabaseHandle } from "@whimview/db";
import { pino } from "pino";
import { z } from "zod";

const logger = pino({
  level: z.enum(["debug", "info", "warn", "error"]).catch("info").parse(process.env["LOG_LEVEL"]),
  base: { service: "web" },
});

let database: DatabaseHandle | undefined;

/** 用到时才连接：构建阶段没有数据库，也不该要求有。报错不带变量的值，里面有密码。 */
function getDatabase(): DatabaseHandle {
  if (!database) {
    const url = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env["DATABASE_URL"]);
    if (!url.success) throw new Error("环境变量 DATABASE_URL 缺失或格式不对（参考 .env.example）");
    database = createDatabase(url.data, {
      onError: (err) => logger.error({ err }, "数据库连接断开"),
    });
  }
  return database;
}

export const api = createApi({
  ping: async () => getDatabase().ping(),
  onError: (err, context) => logger.error({ err, ...context }, "接口出错"),
});
