import { createTransport } from "nodemailer";
import type { MailContent } from "./layout.ts";

export interface MailerOptions {
  /** SMTP 地址，账号密码写在里面。465 端口用 smtps://。 */
  url: string;
  /** 发件人，如 Whimview <no-reply@example.com>。 */
  from: string;
}

export interface Mailer {
  send: (to: string, content: MailContent) => Promise<void>;
}

/** 本地的 Mailpit 和线上的发信服务都走 SMTP，换服务只改地址。 */
export function createMailer({ url, from }: MailerOptions): Mailer {
  const transport = createTransport({
    url,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  return {
    send: async (to, content) => {
      // 收件人按单个地址传，不当成可以用逗号分隔的列表解析。
      await transport.sendMail({ from, to: { name: "", address: to }, ...content });
    },
  };
}
