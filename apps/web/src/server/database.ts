import { createDatabase } from "@whimview/db";
import { z } from "zod";
import { readEnv } from "./env.ts";
import { logger } from "./logger.ts";
import { perRequest, requestScope } from "./request-scope.ts";

/** 用到时才连接。不用手动关：请求结束时平台会收走连接，提前关会打断还在流式输出的页面。 */
export const getDatabase = perRequest(() =>
  createDatabase(
    requestScope().databaseUrl ?? readEnv("DATABASE_URL", z.url({ protocol: /^postgres(ql)?$/ })),
    {
      // Workers 每个请求最多同时开 6 个对外连接，留一个给发信。
      max: 5,
      // 只有空闲连接断开才到这里，平台收走连接时也算；查询出错会从查询本身报出来。
      onError: (err) => logger.debug({ err }, "空闲的数据库连接断开"),
    },
  ),
);
