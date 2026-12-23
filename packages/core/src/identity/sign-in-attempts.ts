import { createHash } from "node:crypto";
import type { Executor } from "@whimview/db";
import { sessions, signInAttempts, verifications } from "@whimview/db/schema/identity";
import { eq, lt, sql } from "drizzle-orm";

/** 同一账号 15 分钟内最多试 10 次密码；期间仍可用邮箱验证码登录或重设密码。 */
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60_000;

const hash = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** 记一次密码登录，返回还准不准试。先记后验，并发猜也绕不过去。 */
export async function allowSignInAttempt(
  db: Executor,
  email: string,
  now = new Date(),
): Promise<boolean> {
  const expiresAt = new Date(now.getTime() + WINDOW_MS);
  const { count, expiresAt: currentExpiry } = signInAttempts;
  const expired = sql`${currentExpiry} <= ${now.toISOString()}::timestamptz`;
  const [row] = await db
    .insert(signInAttempts)
    .values({ emailHash: hash(email), count: 1, expiresAt })
    .onConflictDoUpdate({
      target: signInAttempts.emailHash,
      set: {
        count: sql`case when ${expired} then 1 else ${count} + 1 end`,
        expiresAt: sql`case when ${expired} then excluded.expires_at else ${currentExpiry} end`,
      },
    })
    .returning({ count });
  return (row?.count ?? 1) <= MAX_ATTEMPTS;
}

/** 登录成功或重设密码后清零。 */
export async function clearSignInAttempts(db: Executor, email: string): Promise<void> {
  await db.delete(signInAttempts).where(eq(signInAttempts.emailHash, hash(email)));
}

/** 删掉过期的会话、验证码和计数，由每日清理作业调用。 */
export async function purgeExpiredSignIns(db: Executor, now = new Date()): Promise<number> {
  let deleted = 0;
  for (const table of [sessions, verifications, signInAttempts]) {
    deleted += (await db.delete(table).where(lt(table.expiresAt, now))).rowCount ?? 0;
  }
  return deleted;
}
