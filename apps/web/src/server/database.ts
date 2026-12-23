import { createDatabase, type DatabaseHandle } from "@whimview/db";
import { z } from "zod";
import { readEnv } from "./env.ts";
import { logger } from "./logger.ts";

let database: DatabaseHandle | undefined;

/** 用到时才连接：构建阶段没有数据库，也不该要求有。 */
export function getDatabase(): DatabaseHandle {
  database ??= createDatabase(readEnv("DATABASE_URL", z.url({ protocol: /^postgres(ql)?$/ })), {
    onError: (err) => logger.error({ err }, "数据库连接断开"),
  });
  return database;
}
