import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestScope {
  /** 有 Hyperdrive 时用它给的数据库地址。 */
  databaseUrl: string | undefined;
  /** 响应发出后还要做完的事，不登记就会被平台掐断。 */
  waitUntil: (work: Promise<unknown>) => void;
}

const storage = new AsyncLocalStorage<RequestScope & { values: Map<unknown, unknown> }>();

export const runInRequest = <T>(scope: RequestScope, run: () => T): T =>
  storage.run({ ...scope, values: new Map() }, run);

export function requestScope() {
  const scope = storage.getStore();
  if (!scope) throw new Error("只能在处理请求时用");
  return scope;
}

/** Workers 不许跨请求共用连接，所以每个请求各建一份，同一请求里只建一次。 */
export function perRequest<T>(create: () => T): () => T {
  return () => {
    const { values } = requestScope();
    if (!values.has(create)) values.set(create, create());
    return values.get(create) as T;
  };
}
