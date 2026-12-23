import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import type { ReceivedMail } from "@whimview/emails/testing/inbox";

export const MAIL_DIR = "E2E_MAIL_DIR";

const fileOf = (address: string) => {
  const dir = process.env[MAIL_DIR];
  if (!dir) throw new Error(`没有 ${MAIL_DIR}，测试要经 global-setup.ts 启动`);
  return path.join(dir, `${encodeURIComponent(address)}.jsonl`);
};

export const saveMail = (mail: ReceivedMail) =>
  appendFile(fileOf(mail.to), `${JSON.stringify(mail)}\n`);

/** 等到这个地址收到第 count 封邮件，返回那一封。 */
export async function waitForMail(address: string, count = 1): Promise<ReceivedMail> {
  let mails: string[] = [];
  await expect
    .poll(async () => {
      const content = await readFile(fileOf(address), "utf8").catch(() => "");
      mails = content.split("\n").filter(Boolean);
      return mails.length;
    })
    .toBeGreaterThanOrEqual(count);
  return JSON.parse(mails[count - 1] ?? "") as ReceivedMail;
}

export async function waitForCode(address: string, count = 1): Promise<string> {
  const { subject } = await waitForMail(address, count);
  const code = /\d{6}/.exec(subject)?.[0];
  if (!code) throw new Error(`邮件标题里没有验证码：${subject}`);
  return code;
}
