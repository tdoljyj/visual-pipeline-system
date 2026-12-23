import { renderMail, type MailContent } from "./layout.ts";

export type MailLocale = "zh-CN" | "en";
type CodeKind = "sign-in" | "verify-email" | "reset-password" | "change-email";
type NoticeKind = "email-changed" | "password-changed";

/** 登录相关的邮件。只有 CodeKind 带验证码。 */
export type AuthMailInput =
  | { kind: CodeKind; code: string; minutes: number }
  | { kind: "account-exists"; signInUrl: string }
  | { kind: NoticeKind };

interface Copy {
  notices: Record<NoticeKind, { subject: string; title: string; intro: string; notYou: string }>;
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
      "change-email": {
        subject: (code) => `${code} 是你的 Whimview 改邮箱验证码`,
        title: "确认新邮箱",
        intro: "填入这个验证码，把 Whimview 账号的邮箱改成这个：",
      },
    },
    notices: {
      "email-changed": {
        subject: "你的 Whimview 邮箱已更改",
        title: "邮箱已更改",
        intro: "你的 Whimview 账号换了新邮箱，以后不能再用这个邮箱登录。",
        notYou: "不是你本人操作的话，请马上回复这封邮件告诉我们。",
      },
      "password-changed": {
        subject: "你的 Whimview 密码已更改",
        title: "密码已更改",
        intro: "你的 Whimview 账号刚刚设置了新密码。",
        notYou: "不是你本人操作的话，请马上在登录页面点“忘记密码”重设。",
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
      "change-email": {
        subject: (code) => `${code} is your Whimview email change code`,
        title: "Confirm your new email",
        intro: "Enter this code to use this email for your Whimview account:",
      },
    },
    notices: {
      "email-changed": {
        subject: "Your Whimview email was changed",
        title: "Email changed",
        intro: "Your Whimview account has a new email. You can no longer sign in with this one.",
        notYou: "If this wasn't you, reply to this email right away.",
      },
      "password-changed": {
        subject: "Your Whimview password was changed",
        title: "Password changed",
        intro: "A new password was just set for your Whimview account.",
        notYou: "If this wasn't you, reset your password from the sign-in page right away.",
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
  if (!("code" in mail)) {
    const { subject, title, intro, notYou } = copy.notices[mail.kind];
    return renderMail({
      locale,
      subject,
      title,
      blocks: [
        { type: "text", text: intro },
        { type: "note", text: notYou },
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
