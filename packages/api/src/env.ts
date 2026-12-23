import type { authorize } from "@whimview/core/workspace";
import type { UserId } from "@whimview/shared";
import type { RequestIdVariables } from "hono/request-id";

/** 数据库连接。类型从业务函数取，接口层不直接依赖数据库包。 */
export type Db = Parameters<typeof authorize>[0];

export interface ApiEnv {
  Variables: RequestIdVariables;
}

export interface ApiDeps {
  /** 用到时才连接。 */
  db: () => Db;
  /** 当前登录的用户，没登录返回 null。 */
  getUser: (headers: Headers) => Promise<{ id: UserId } | null>;
  /** 查一次数据库，连不上就抛错。 */
  ping: () => Promise<void>;
  /** 处理 /api/auth/* 的全部请求。 */
  auth: (request: Request) => Promise<Response>;
  /** 意料之外的错误，用来写日志。 */
  onError: (error: unknown, context: { requestId: string; method: string; path: string }) => void;
}
