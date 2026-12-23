import { startInbox } from "../src/testing/inbox.ts";

const inbox = await startInbox({
  port: 1025,
  onMail: ({ to, subject, text }) => {
    console.log(`\n── 发给 ${to}\n${subject}\n\n${text}`);
  },
});
console.log(`本地收信已就绪：${inbox.url}，收到的邮件会显示在这里。\n按 Ctrl+C 停止。`);
