import { expect, test } from "vitest";
import { renderAuthMail } from "./auth-mail.ts";
import { renderMail } from "./layout.ts";

test.each(["sign-in", "verify-email", "reset-password", "change-email"] as const)(
  "%s 的标题、网页版和纯文本版都有验证码，两种语言各发各的",
  (kind) => {
    const zh = renderAuthMail({ kind, code: "123456", minutes: 10 }, "zh-CN");
    const en = renderAuthMail({ kind, code: "123456", minutes: 10 }, "en");
    for (const mail of [zh, en]) {
      expect(mail.subject).toContain("123456");
      expect(mail.html).toContain("123456");
      expect(mail.text).toContain("123456");
    }
    expect(zh.text).toContain("10 分钟");
    expect(en.text).toContain("10 minutes");
    expect(en.text).not.toMatch(/\p{Script=Han}/u);
  },
);

test("账号已存在的提醒给出登录地址", () => {
  const signInUrl = "https://example.com/sign-in";
  const mail = renderAuthMail({ kind: "account-exists", signInUrl }, "zh-CN");
  expect(mail.html).toContain(`href="${signInUrl}"`);
  expect(mail.text).toContain(signInUrl);
});

test("文字里的标签和引号会转义", () => {
  const { html, text } = renderMail({
    locale: "en",
    subject: "<b>",
    title: `"><script>`,
    blocks: [{ type: "link", label: "a&b", url: `https://example.com/?a="` }],
  });
  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;b&gt;");
  expect(html).toContain('href="https://example.com/?a=&quot;"');
  expect(text).toContain(`"><script>`);
});

test.each(["email-changed", "password-changed"] as const)(
  "%s 的通知说清不是本人时怎么办",
  (kind) => {
    const zh = renderAuthMail({ kind }, "zh-CN");
    const en = renderAuthMail({ kind }, "en");
    expect(zh.text).toContain("不是你本人操作");
    expect(en.text).toContain("If this wasn't you");
    expect(en.text).not.toMatch(/\p{Script=Han}/u);
  },
);
