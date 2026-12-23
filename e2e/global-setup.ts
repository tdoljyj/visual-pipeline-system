import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { migrateDatabase } from "@whimview/db/migrate";
import { startLocalPostgres } from "@whimview/db/testing/local-postgres";
import { startInbox } from "@whimview/emails/testing/inbox";
import { DATABASE } from "./database.ts";
import { MAIL_DIR, saveMail } from "./mail.ts";
import { startWebsite } from "./workerd.ts";

const PORT = 3100;
const DATABASE_PORT = 54330;
const MAIL_PORT = 54331;
export const BASE_URL = `http://127.0.0.1:${PORT}`;

/** 起用完即删的数据库和收信服务，跑迁移，再启动构建好的网站。要先构建：`pnpm e2e` 会自动做。 */
export default async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), "whimview-e2e-"));
  const database = await startLocalPostgres({
    dataDir: path.join(dir, "pg"),
    port: DATABASE_PORT,
  });
  // 测试进程会继承这两个变量，凭它们找到收到的邮件和数据库。
  process.env[MAIL_DIR] = dir;
  process.env[DATABASE] = database.url;
  const inbox = await startInbox({ port: MAIL_PORT, onMail: saveMail });
  let website: Awaited<ReturnType<typeof startWebsite>> | undefined;

  const stop = async () => {
    await website?.dispose();
    await inbox.stop();
    await database.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  };

  try {
    await migrateDatabase(database.url);
    website = await startWebsite({
      web: path.resolve(import.meta.dirname, "../apps/web"),
      port: PORT,
      env: {
        DATABASE_URL: database.url,
        APP_URL: BASE_URL,
        AUTH_SECRET: randomBytes(32).toString("hex"),
        SMTP_URL: inbox.url,
        EMAIL_FROM: "Whimview <no-reply@whimview.test>",
        // 只为让按钮显示出来，测试不会真的跳去第三方。
        GITHUB_CLIENT_ID: "e2e",
        GITHUB_CLIENT_SECRET: "e2e",
      },
    });
    await waitUntilReady();
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}

async function waitUntilReady(): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${BASE_URL}/api/readyz`).catch(() => undefined);
    if (response?.ok) return;
    await sleep(200);
  }
  throw new Error("网站 60 秒内没有就绪");
}
