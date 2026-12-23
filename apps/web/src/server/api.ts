import { createApi } from "@whimview/api";
import { getAuth } from "./auth.ts";
import { getDatabase } from "./database.ts";
import { logger } from "./logger.ts";

export const api = createApi({
  db: () => getDatabase().db,
  getUser: (headers) => getAuth().getUser(headers),
  ping: async () => getDatabase().ping(),
  auth: async (request) => getAuth().handler(request),
  onError: (err, context) => logger.error({ err, ...context }, "接口出错"),
});
