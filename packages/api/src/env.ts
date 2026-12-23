import type { RequestIdVariables } from "hono/request-id";

export interface ApiEnv {
  Variables: RequestIdVariables;
}

export interface ApiDeps {
  /** 查一次数据库，连不上就抛错。 */
  ping: () => Promise<void>;
  /** 意料之外的错误，用来写日志。 */
  onError: (error: unknown, context: { requestId: string; method: string; path: string }) => void;
}
