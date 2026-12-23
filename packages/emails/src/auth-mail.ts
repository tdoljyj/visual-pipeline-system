import { renderMail, type MailContent } from "./layout.ts";

export type MailLocale = "zh-CN" | "en";
type CodeKind = "sign-in" | "verify-email" | "reset-password";

/** 登录相关的邮件。account-exists 不带验证码。 */
export type AuthMailInput =
  { kind: CodeKind; code: string; minutes: number } | { kind: "account-exists"; signInUrl: string };

interface Copy {
  codes: Record<CodeKind, { subject: (code: string) => string; title: string; intro: string }>;
  expires: (minutes: number) => string;
  exists: { subject: string; title: string; intro: string; action: string };
  ignore: string;
}

const COPY: Record<MailLocale, Copy> = {
  "zh-CN": {
    codes: {
      "sign-in": {
        subject: (code) => `${code} 是你的 Whimview 登录验证码`,
        title: "登录 Whimview",
        intro: "在登录页面填入这个验证码：",
      },
      "verify-email": {
        subject: (code) => `${code} 是你的 Whimview 注册验证码`,
        title: "验证你的邮箱",
        intro: "填入这个验证码，完成 Whimview 账号注册：",
      },
      "reset-password": {
        subject: (code) => `${code} 是你的 Whimview 重设密码验证码`,
        title: "重设密码",
        intro: "填入这个验证码，设置新密码：",
      },
    },
    expires: (minutes) => `${minutes} 分钟内有效。不要把验证码告诉任何人。`,
    exists: {
      subject: "你已经有 Whimview 账号了",
      title: "这个邮箱已经注册过",
      intro: "刚才有人用这个邮箱注册 Whimview。你已经有账号，直接登录就行，忘了密码可以重设。",
      action: "去登录",
    },
    ignore: "不是你本人操作的话，不用理会这封邮件，账号不会有变化。",
  },
  en: {
    codes: {
      "sign-in": {
        subject: (code) => `${code} is your Whimview sign-in code`,
        title: "Sign in to Whimview",
        intro: "Enter this code on the sign-in page:",
      },
      "verify-email": {
        subject: (code) => `${code} is your Whimview sign-up code`,
        title: "Verify your email",
        intro: "Enter this code to finish creating your Whimview account:",
      },
      "reset-password": {
        subject: (code) => `${code} is your Whimview password reset code`,
        title: "Reset your password",
        intro: "Enter this code to set a new password:",
      },
    },
    expires: (minutes) => `The code works for ${minutes} minutes. Don't share it with anyone.`,
    exists: {
      subject: "You already have a Whimview account",
      title: "This email is already registered",
      intro:
        "Someone just tried to sign up for Whimview with this email. You already have an account, so just sign in. If you forgot your password, you can reset it.",
      action: "Sign in",
    },
    ignore: "If this wasn't you, ignore this email. Your account won't change.",
  },
};

export function renderAuthMail(mail: AuthMailInput, locale: MailLocale): MailContent {
  const copy = COPY[locale];
  if (mail.kind === "account-exists") {
    const { subject, title, intro, action } = copy.exists;
    return renderMail({
      locale,
      subject,
      title,
      blocks: [
        { type: "text", text: intro },
        { type: "link", label: action, url: mail.signInUrl },
        { type: "note", text: copy.ignore },
      ],
    });
  }
  const { subject, title, intro } = copy.codes[mail.kind];
  return renderMail({
    locale,
    subject: subject(mail.code),
    title,
    blocks: [
      { type: "text", text: intro },
      { type: "code", code: mail.code },
      { type: "text", text: copy.expires(mail.minutes) },
      { type: "note", text: copy.ignore },
    ],
  });
}
