import PostalMime from "postal-mime";
import { SMTPServer } from "smtp-server";

export interface ReceivedMail {
  to: string;
  subject: string;
  text: string;
}

export interface Inbox {
  /** 给 SMTP_URL 用的地址。 */
  url: string;
  stop: () => Promise<void>;
}

/** 本机收信：什么邮件都收下，交给 onMail，不会真的发出去。只给测试和本地开发用。 */
export async function startInbox(options: {
  port: number;
  onMail: (mail: ReceivedMail) => void | Promise<void>;
}): Promise<Inbox> {
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["AUTH", "STARTTLS"],
    onData: (stream, session, done) => {
      const receive = async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        const { subject = "", text = "" } = await PostalMime.parse(Buffer.concat(chunks));
        for (const { address } of session.envelope.rcptTo) {
          await options.onMail({ to: address, subject, text });
        }
      };
      receive().then(
        () => done(),
        (error: unknown) => done(error instanceof Error ? error : new Error(String(error))),
      );
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => resolve());
  });
  return {
    url: `smtp://127.0.0.1:${options.port}`,
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
