import { allowSignInAttempt, clearSignInAttempts } from "@whimview/core/identity";
import type { Database } from "@whimview/db";
import { newId, type Region, resolveRegion } from "@whimview/shared";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { authAdapter } from "./adapter.ts";
import { isPasswordLeaked } from "./passwords.ts";

const DAY = 24 * 60 * 60;
export const CODE_MINUTES = 10;

/** 邮件的用途。account-exists 不带验证码。 */
export type AuthMail =
  | { kind: "sign-in" | "verify-email" | "reset-password"; to: string; code: string }
  | { kind: "account-exists"; to: string };

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface AuthOptions {
  db: Database;
  /** 站点地址，如 https://whimview.com。https 时 Cookie 自动加 Secure。 */
  baseUrl: string;
  /** 签名密钥，至少 32 个字符。 */
  secret: string;
  /** 没配凭据的不启用。 */
  google?: OAuthCredentials | undefined;
  github?: OAuthCredentials | undefined;
  /** headers 是触发这封邮件的请求的，用来定语言。 */
  sendMail: (mail: AuthMail, headers: Headers) => Promise<void>;
  onError: (error: unknown, message: string) => void;
  /** 测试用：替换泄露密码查询，不联网。 */
  isPasswordLeaked?: (password: string) => Promise<boolean>;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  image: string | null;
}

export interface Auth {
  /** 处理 /api/auth/* 的全部请求。 */
  handler: (request: Request) => Promise<Response>;
  /** 当前登录的用户；没登录或已过期返回 null。只读，不顺延会话。 */
  getUser: (headers: Headers) => Promise<SessionUser | null>;
}

const displayName = (name: string | undefined, email: string) =>
  (name?.trim() || email.split("@")[0] || email).slice(0, 80);

/**
 * 登录。密码注册分两步：先建未验证的账号并发验证码，再用“验证码 + 密码”走重设密码接口激活。
 * 这样生效的永远是持有邮箱的人填的密码，别人抢先拿这个邮箱注册也没用。
 */
export function createAuth(options: AuthOptions): Auth {
  const { db } = options;
  const leaked =
    options.isPasswordLeaked ??
    ((password: string) =>
      isPasswordLeaked(password, (error) => options.onError(error, "泄露密码查询失败，已放行")));
  const background = (work: Promise<unknown>) => {
    work.catch((error: unknown) => options.onError(error, "登录的后台任务失败"));
  };

  const auth = betterAuth({
    appName: "Whimview",
    baseURL: options.baseUrl,
    basePath: "/api/auth",
    secret: options.secret,
    telemetry: { enabled: false },
    logger: {
      level: "error",
      log: (_level, message, ...details) =>
        options.onError(details.find((d) => d instanceof Error) ?? new Error(message), message),
    },
    database: authAdapter(db),
    // 验证邮箱只能走“验证码 + 密码”那条路，原因见上。
    disabledPaths: ["/email-otp/verify-email", "/verify-email", "/send-verification-email"],
    user: {
      additionalFields: {
        region: { type: "string", required: false, input: false, returned: false },
        deletedAt: { type: "date", required: false, input: false, returned: false },
      },
    },
    session: { expiresIn: 30 * DAY, updateAge: DAY, freshAge: 10 * 60 },
    account: { encryptOAuthTokens: true },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: ({ user }) => clearSignInAttempts(db, user.email),
    },
    socialProviders: {
      ...(options.google && { google: options.google }),
      ...(options.github && { github: options.github }),
    },
    plugins: [
      emailOTP({
        expiresIn: CODE_MINUTES * 60,
        storeOTP: "hashed",
        rateLimit: { window: 60, max: 5 },
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          const headers = ctx?.headers ?? new Headers();
          if (type === "sign-in") {
            return options.sendMail({ kind: "sign-in", to: email, code: otp }, headers);
          }
          if (type !== "forget-password") return;
          const found = await ctx?.context.internalAdapter.findUserByEmail(email);
          const kind = found?.user.emailVerified ? "reset-password" : "verify-email";
          await options.sendMail({ kind, to: email, code: otp }, headers);
        },
      }),
    ],
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/get-session": false,
      },
    },
    advanced: {
      database: { generateId: () => newId<string>() },
      cookiePrefix: "whimview",
      // 显式打开：Better Auth 在测试环境默认关掉来源检查，那样测不出跨站请求。
      disableOriginCheck: false,
      // 发邮件不让请求等：既快，也不会因为耗时不同泄露邮箱是否注册过。
      backgroundTasks: { handler: background },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const region: Region = resolveRegion({});
            return { data: { ...user, name: displayName(user.name, user.email), region } };
          },
        },
        update: {
          before: async (user) =>
            typeof user.name === "string"
              ? { data: { ...user, name: user.name.trim().slice(0, 80) } }
              : undefined,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (ctx.path === "/sign-in/email" && typeof body["email"] === "string") {
          if (!(await allowSignInAttempt(db, body["email"]))) {
            throw new APIError("TOO_MANY_REQUESTS", {
              code: "TOO_MANY_ATTEMPTS",
              message: "Too many attempts for this account",
            });
          }
          return;
        }
        const setsPassword = ["/sign-up/email", "/change-password", "/email-otp/reset-password"];
        const password = body["newPassword"] ?? body["password"];
        if (setsPassword.includes(ctx.path) && typeof password === "string") {
          if (await leaked(password)) {
            throw new APIError("BAD_REQUEST", {
              code: "PASSWORD_COMPROMISED",
              message: "This password appeared in a data breach",
            });
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.context.returned instanceof APIError) return;
        const email = (ctx.body as { email?: unknown } | undefined)?.email;
        if (typeof email !== "string") return;
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await clearSignInAttempts(db, email);
        }
        if (ctx.path === "/sign-up/email") {
          const headers = ctx.headers ?? new Headers();
          background(welcome(email.toLowerCase(), headers));
        }
      }),
    },
  });

  /** 注册请求之后发信：未验证的发验证码，已有账号的提醒去登录。两种情况页面上看不出区别。 */
  async function welcome(email: string, headers: Headers): Promise<void> {
    const { internalAdapter } = await auth.$context;
    const found = await internalAdapter.findUserByEmail(email);
    if (found?.user.emailVerified) {
      await options.sendMail({ kind: "account-exists", to: email }, headers);
    } else {
      await auth.api.requestPasswordResetEmailOTP({ body: { email }, headers });
    }
  }

  return {
    handler: (request) => auth.handler(request),
    getUser: async (headers) => {
      const session = await auth.api.getSession({ headers, query: { disableRefresh: true } });
      if (!session) return null;
      const { id, email, name, image } = session.user;
      return { id, email, name, image: image ?? null };
    },
  };
}
