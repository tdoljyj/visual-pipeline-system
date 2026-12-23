import handler from "vinext/server/app-router-entry";
import { runInRequest } from "./server/request-scope.ts";

interface Env {
  ASSETS: { fetch: typeof fetch };
  /** 线上才有；本机和测试直接用 DATABASE_URL。 */
  HYPERDRIVE?: { connectionString: string };
}

interface Context {
  waitUntil: (work: Promise<unknown>) => void;
  passThroughOnException: () => void;
}

export default {
  fetch: (request: Request, env: Env, context: Context) =>
    runInRequest(
      {
        databaseUrl: env.HYPERDRIVE?.connectionString,
        waitUntil: (work) => context.waitUntil(work),
      },
      () => handler.fetch(request, env, context),
    ),
};
