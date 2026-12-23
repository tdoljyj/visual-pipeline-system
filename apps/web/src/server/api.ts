import { createAgentApi, createApi } from "@whimview/api";
import { getAuth, getBaseUrl } from "./auth.ts";
import { getDatabase } from "./database.ts";
import { logger } from "./logger.ts";

export const api = createApi({
  db: () => getDatabase().db,
  getUser: (headers) => getAuth().getUser(headers),
  ping: async () => getDatabase().ping(),
  auth: async (request) => getAuth().handler(request),
  removeConnection: async (userId, id) => getAuth().removeConnection(userId, id),
  onError: (err, context) => logger.error({ err, ...context }, "接口出错"),
});

/** 给 Agent 用的接口。地址要读配置，构建时没有，用到时才创建。 */
export const agentApi = () =>
  createAgentApi({
    db: () => getDatabase().db,
    baseUrl: getBaseUrl(),
    onError: (err, message) => logger.error({ err }, message),
  });
