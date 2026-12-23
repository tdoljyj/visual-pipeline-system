import { type DrizzleAdapterConfig, drizzleAdapter } from "@better-auth/drizzle-adapter";
import { setUpUser } from "@whimview/core/identity";
import type { Database, Executor, Transaction } from "@whimview/db";
import * as schema from "@whimview/db/schema/identity";
import type { Region, UserId } from "@whimview/shared";
import type { BetterAuthOptions } from "better-auth";

type Adapter = ReturnType<ReturnType<typeof drizzleAdapter>>;

const config: DrizzleAdapterConfig = { provider: "pg", schema, usePlural: true };

/**
 * Better Auth 的数据库适配器，外加两条我们自己的规则：
 * 1. 建账号时在同一个事务里建好个人工作区并记事件，不会留下没有工作区的账号；
 * 2. 已注销的账号查不到，同一邮箱可以重新注册。
 */
export function authAdapter(db: Database) {
  return (options: BetterAuthOptions): Adapter => {
    const base = (executor: Executor) =>
      drizzleAdapter(executor, { ...config, transaction: true })(options);

    const withoutDeleted = (inner: Adapter): Pick<Adapter, "findOne" | "findMany"> => {
      const active = { field: "deletedAt", value: null };
      return {
        findOne: (query) =>
          inner.findOne(
            query.model === "user" ? { ...query, where: [...query.where, active] } : query,
          ),
        findMany: (query) =>
          inner.findMany(
            query.model === "user" ? { ...query, where: [...(query.where ?? []), active] } : query,
          ),
      };
    };

    const inTransaction = (tx: Transaction): Adapter => {
      const inner = base(tx);
      const adapter: Adapter = {
        ...inner,
        ...withoutDeleted(inner),
        create: async (query) => {
          const row = await inner.create(query);
          if (query.model === "user") {
            const user = row as unknown as { id: UserId; name: string; region: Region };
            await setUpUser(tx, user);
          }
          return row as never;
        },
        transaction: (run) => run(adapter),
      };
      return adapter;
    };

    const inner = base(db);
    const transaction: Adapter["transaction"] = (run) =>
      db.transaction((tx) => run(inTransaction(tx)));
    return {
      ...inner,
      ...withoutDeleted(inner),
      create: (query) =>
        query.model === "user"
          ? transaction((adapter) => adapter.create(query))
          : inner.create(query),
      transaction,
    };
  };
}
