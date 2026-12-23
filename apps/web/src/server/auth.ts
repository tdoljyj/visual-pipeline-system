import { CODE_MINUTES, createAuth, type Auth, type OAuthCredentials } from "@whimview/auth";
import { createMailer, renderAuthMail } from "@whimview/emails";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { localeFromHeaders } from "../preferences.ts";
import { getDatabase } from "./database.ts";
import { readEnv } from "./env.ts";
import { logger } from "./logger.ts";

export const SOCIAL_PROVIDERS = ["google", "github"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

/** 示例配置里的密钥人人看得到，只许本机用。 */
const EXAMPLE_SECRET = "local-development-only";

/** 没配就不启用；只配一半是配置写错了，直接报错。 */
function readCredentials(provider: SocialProvider): OAuthCredentials | undefined {
  const prefix = provider.toUpperCase();
  const names = [`${prefix}_CLIENT_ID`, `${prefix}_CLIENT_SECRET`] as const;
  if (names.every((name) => !process.env[name])) return undefined;
  const [clientId, clientSecret] = names.map((name) => readEnv(name, z.string()));
  return { clientId: clientId!, clientSecret: clientSecret! };
}

export const enabledProviders = (): SocialProvider[] =>
  SOCIAL_PROVIDERS.filter((provider) => readCredentials(provider));

/** 本站地址，不带末尾的斜杠。 */
export const getBaseUrl = () => new URL(readEnv("APP_URL", z.url({ protocol: /^https?$/ }))).origin;

let auth: Auth | undefined;

/** 用到时才创建，理由同数据库。 */
export function getAuth(): Auth {
  if (!auth) {
    const baseUrl = getBaseUrl();
    const mailer = createMailer({
      url: readEnv("SMTP_URL", z.url({ protocol: /^smtps?$/ })),
      from: readEnv("EMAIL_FROM", z.string()),
    });
    auth = createAuth({
      db: getDatabase().db,
      baseUrl,
      secret: readEnv(
        "AUTH_SECRET",
        z
          .string()
          .min(32)
          .refine((value) => baseUrl.startsWith("http:") || !value.startsWith(EXAMPLE_SECRET)),
      ),
      google: readCredentials("google"),
      github: readCredentials("github"),
      sendMail: async (mail, requestHeaders) => {
        const content = renderAuthMail(
          mail.kind === "account-exists"
            ? { kind: mail.kind, signInUrl: `${baseUrl}/sign-in` }
            : "code" in mail
              ? { kind: mail.kind, code: mail.code, minutes: CODE_MINUTES }
              : { kind: mail.kind },
          localeFromHeaders(requestHeaders),
        );
        await mailer.send(mail.to, content);
      },
      onError: (err, message) => logger.error({ err }, message),
    });
  }
  return auth;
}

/** 当前登录的用户。没带登录 Cookie 就不查库；一次页面渲染里只查一次。 */
export const getUser = cache(async () => {
  const hasSession = (await cookies()).getAll().some(({ name }) => name.endsWith("session_token"));
  return hasSession ? getAuth().getUser(await headers()) : null;
});

/** 账号设置页的内容；没登录就去登录页。 */
export async function requireAccount() {
  const account = (await getUser()) && (await getAuth().getAccount(await headers()));
  return account || redirect("/sign-in");
}
