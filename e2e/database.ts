import { randomUUID } from "node:crypto";
import { createDatabase } from "@whimview/db";

export const DATABASE = "E2E_DATABASE_URL";

/** 只用来造页面上造不出来的状态。email 是用例自己生成的，可以直接拼进语句。 */
async function run(statement: string) {
  const url = process.env[DATABASE];
  if (!url) throw new Error(`没有 ${DATABASE}，测试要经 global-setup.ts 启动`);
  const database = createDatabase(url, { max: 1 });
  try {
    const { rowCount } = await database.db.execute(statement);
    if (!rowCount) throw new Error(`没有改到任何数据：${statement}`);
  } finally {
    await database.close();
  }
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
