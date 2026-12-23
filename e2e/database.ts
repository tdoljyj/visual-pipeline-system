import { randomUUID } from "node:crypto";
import { createDatabase } from "@whimview/db";

export const DATABASE = "E2E_DATABASE_URL";

/** 只用来造页面上造不出来的状态。email 是用例自己生成的，可以直接拼进语句。 */
async function run(statement: string): Promise<void> {
  if (!(await count(statement))) throw new Error(`没有改到任何数据：${statement}`);
}

async function count(statement: string): Promise<number> {
  const database = createDatabase(databaseUrl(), { max: 1 });
  try {
    return (await database.db.execute(statement)).rowCount ?? 0;
  } finally {
    await database.close();
  }
}

export function databaseUrl(): string {
  const url = process.env[DATABASE];
  if (!url) throw new Error(`没有 ${DATABASE}，测试要经 global-setup.ts 启动`);
  return url;
}

/** 造一条早该清掉的旧事件，返回查它还在不在的函数。 */
export async function addExpiredEvent(): Promise<() => Promise<boolean>> {
  const id = randomUUID();
  await run(
    `insert into outbox_events (id, type, payload, processed_at)
     values ('${id}', 'e2e.expired', '{}', now() - interval '31 days')`,
  );
  return async () => (await count(`select 1 from outbox_events where id = '${id}'`)) > 0;
}

const userId = (email: string) => `(select id from users where email = '${email}')`;

/** 让这个人看起来是 11 分钟前登录的，敏感操作会要求再验证一次。 */
export const ageSessions = (email: string) =>
  run(
    `update sessions set created_at = now() - interval '11 minutes' where user_id = ${userId(email)}`,
  );

/** 测试里不能真的去 GitHub 授权，直接写入绑定。 */
export const linkGithub = (email: string) => {
  const id = randomUUID();
  return run(
    `insert into accounts (id, user_id, provider_id, account_id, created_at, updated_at)
     values ('${id}', ${userId(email)}, 'github', '${id}', now(), now())`,
  );
};
