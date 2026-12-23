import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { allowSignInAttempt, clearSignInAttempts } from "@whimview/core/identity";
import type { Database } from "@whimview/db";
import { newId, type Region, resolveRegion, type UserId } from "@whimview/shared";
import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sensitiveSessionMiddleware,
} from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { jwt } from "better-auth/plugins/jwt";
import { authAdapter } from "./adapter.ts";
import {
  type Connection,
  type ConnectionRequest,
  isConnected,
  listConnections,
  readConnectionRequest,
  removeConnection,
} from "./connections.ts";
import { isPasswordLeaked } from "./passwords.ts";

export type { Connection, ConnectionRequest } from "./connections.ts";

const DAY = 24 * 60 * 60;
export const CODE_MINUTES = 10;
/** 敏感操作要求这么久以内验证过身份，单位秒。 */
const FRESH_SECONDS = 10 * 60;
/** Agent 连接的唯一权限：以用户的身份看和改设计稿。 */
const AGENT_SCOPE = "designs";
/** 昵称和职业的最大长度。 */
const PROFILE_MAX = 80;

/**
 * 动手前要再验一次身份的接口。解绑由 Better Auth 自己查；改密码要填当前密码，本身就是验证；
 * 确认改邮箱用的验证码只有验证过身份才拿得到，不再查一遍。
 */
const NEEDS_FRESH = ["/set-password", "/email-otp/request-email-change", "/link-social"];
const SETS_PASSWORD = [
  "/sign-up/email",
  "/change-password",
  "/set-password",
  "/email-otp/reset-password",
];

/** 邮件的用途。只有第一组带验证码。 */
export type AuthMail =
  | {
      kind: "sign-in" | "verify-email" | "reset-password" | "change-email";
      to: string;
      code: string;
    }
  | { kind: "account-exists" | "email-changed" | "password-changed"; to: string };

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
  /** 响应发出后还在跑的事交给它；在 Workers 上不给，信会发到一半被掐断。 */
  waitUntil?: (work: Promise<unknown>) => void;
  /** 测试用：替换泄露密码查询，不联网。 */
  isPasswordLeaked?: (password: string) => Promise<boolean>;
}

export interface SessionUser {
  id: UserId;
  email: string;
  name: string;
  image: string | null;
}

/** 账号设置页要看的内容。 */
export interface Account extends SessionUser {
  occupation: string;
  hasPassword: boolean;
  /** 已绑定的第三方账号。id 用来解绑。 */
  linked: { id: string; provider: string }[];
}

export interface Auth {
  /** 处理 /api/auth/* 的全部请求。 */
  handler: (request: Request) => Promise<Response>;
  /** 当前登录的用户；没登录或已过期返回 null。只读，不顺延会话。 */
  getUser: (headers: Headers) => Promise<SessionUser | null>;
  /** 当前登录用户的账号设置；没登录返回 null。 */
  getAccount: (headers: Headers) => Promise<Account | null>;
  /** 同意页要显示的内容。query 是页面地址里的查询串；不是本站签发的或已过期返回 null。 */
  getConnectionRequest: (query: string) => Promise<ConnectionRequest | null>;
  listConnections: (userId: UserId) => Promise<Connection[]>;
  removeConnection: (userId: UserId, id: string) => Promise<void>;
  /** 处理 Agent 发来的请求：验过令牌才交给 handle，否则告诉 Agent 去哪里登录。 */
  withAgent: (
    request: Request,
    handle: (request: Request, userId: UserId) => Promise<Response>,
  ) => Promise<Response>;
}

const displayName = (name: string | undefined, email: string) =>
  (name?.trim() || email.split("@")[0] || email).slice(0, PROFILE_MAX);

/**
 * 登录。密码注册分两步：先建未验证的账号并发验证码，再用“验证码 + 密码”走重设密码接口激活。
 * 这样生效的永远是持有邮箱的人填的密码，别人抢先拿这个邮箱注册也没用。
 */
export function createAuth(options: AuthOptions): Auth {
  const { db } = options;
  const agentResource = new URL("/mcp", options.baseUrl).href;
  const leaked =
    options.isPasswordLeaked ??
    ((password: string) =>
      isPasswordLeaked(password, (error) => options.onError(error, "泄露密码查询失败，已放行")));
  const background = (work: Promise<unknown>) => {
    const done = work.catch((error: unknown) => options.onError(error, "登录的后台任务失败"));
    options.waitUntil?.(done);
  };
  const checkAttempt = async (email: string) => {
    if (await allowSignInAttempt(db, email)) return;
    throw new APIError("TOO_MANY_REQUESTS", {
      code: "TOO_MANY_ATTEMPTS",
      message: "Too many attempts for this account",
    });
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
    // /token 能用网页会话换令牌，绕过同意页，用不到就关掉。
    disabledPaths: [
      "/email-otp/verify-email",
      "/verify-email",
      "/send-verification-email",
      "/token",
    ],
    user: {
      additionalFields: {
        region: { type: "string", required: false, input: false, returned: false },
        deletedAt: { type: "date", required: false, input: false, returned: false },
        occupation: { type: "string", required: false },
      },
    },
    session: { expiresIn: 30 * DAY, updateAge: DAY, freshAge: FRESH_SECONDS },
    account: {
      encryptOAuthTokens: true,
      // 只影响登录后主动绑定：第三方账号的邮箱常和这里的不同。
      accountLinking: { allowDifferentEmails: true },
    },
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
        changeEmail: { enabled: true },
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          const headers = ctx?.headers ?? new Headers();
          if (type === "sign-in" || type === "change-email") {
            return options.sendMail({ kind: type, to: email, code: otp }, headers);
          }
          if (type !== "forget-password") return;
          const found = await ctx?.context.internalAdapter.findUserByEmail(email);
          const kind = found?.user.emailVerified ? "reset-password" : "verify-email";
          await options.sendMail({ kind, to: email, code: otp }, headers);
        },
      }),
      jwt({ disableSettingJwtHeader: true }),
      // Agent 事先不认识 Whimview，所以允许它自己登记（动态注册，或用网址当身份）。
      mcp({
        loginPage: "/sign-in",
        consentPage: "/consent",
        resource: agentResource,
        scopes: [AGENT_SCOPE, "offline_access"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
      }),
      cimd({
        // 地址由插件先验过。Workers 的 fetch 只出公网，不会碰到内网；跳转一律不跟。
        fetchClientMetadataResource: (input, init) =>
          fetch(input as string | URL, { ...init, redirect: "manual" }),
        metadataProfile: "mcp-2026-07-28",
      }),
      {
        id: "whimview-account",
        endpoints: {
          // Better Auth 的 setPassword 只能在服务端调用；没有密码的人要在设置页里设，所以开个入口。
          setPasswordFromSettings: createAuthEndpoint(
            "/set-password",
            { method: "POST", use: [sensitiveSessionMiddleware] },
            async (ctx): Promise<{ status: boolean }> => {
              const body = ctx.body as unknown as { newPassword: string };
              await auth.api.setPassword({ body, headers: ctx.headers ?? new Headers() });
              return ctx.json({ status: true });
            },
          ),
        },
      },
    ],
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/change-password": { window: 60, max: 5 },
        "/set-password": { window: 60, max: 5 },
        "/get-session": false,
      },
    },
    advanced: {
      database: { generateId: () => newId<string>() },
      cookiePrefix: "whimview",
      // Cloudflare 写入的真实 IP。x-forwarded-for 前半段由访客自己带来，不能信。
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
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
          before: async (user) => {
            const data: Record<string, unknown> = { ...user };
            if (typeof data["name"] === "string") {
              data["name"] = data["name"].trim().slice(0, PROFILE_MAX);
            }
            if (typeof data["occupation"] === "string") {
              data["occupation"] = data["occupation"].trim().slice(0, PROFILE_MAX) || null;
            }
            return { data };
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (ctx.path === "/sign-in/email" && typeof body["email"] === "string") {
          return checkAttempt(body["email"]);
        }
        if (ctx.path === "/update-user") {
          if ("image" in body) {
            throw new APIError("BAD_REQUEST", {
              code: "IMAGE_NOT_ALLOWED",
              message: "The avatar can't be set to an arbitrary URL",
            });
          }
          if (typeof body["name"] === "string" && !body["name"].trim()) {
            throw new APIError("BAD_REQUEST", { code: "NAME_REQUIRED", message: "Name is empty" });
          }
          return;
        }
        if (NEEDS_FRESH.includes(ctx.path)) {
          // 没登录的交给接口自己拒绝。
          const current = await getSessionFromCtx(ctx);
          const created = current && new Date(current.session.createdAt).getTime();
          if (created && Date.now() - created >= FRESH_SECONDS * 1000) {
            throw new APIError("FORBIDDEN", {
              code: "SESSION_NOT_FRESH",
              message: "Verify your identity again",
            });
          }
        }
        const password = body["newPassword"] ?? body["password"];
        if (SETS_PASSWORD.includes(ctx.path) && typeof password === "string") {
          if (await leaked(password)) {
            throw new APIError("BAD_REQUEST", {
              code: "PASSWORD_COMPROMISED",
              message: "This password appeared in a data breach",
            });
          }
        }
        if (ctx.path === "/change-password") {
          // 和登录共用次数限制，偷到会话的人也不能在这里慢慢猜密码。
          const current = await getSessionFromCtx(ctx);
          if (current) await checkAttempt(current.user.email);
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.context.returned instanceof APIError) return;
        const headers = ctx.headers ?? new Headers();
        // 发请求时的登录用户；改邮箱时这里还是旧邮箱。
        const current = ctx.context.session?.user.email;
        if (current && ctx.path === "/email-otp/change-email") {
          background(options.sendMail({ kind: "email-changed", to: current }, headers));
          return;
        }
        if (current && (ctx.path === "/change-password" || ctx.path === "/set-password")) {
          await clearSignInAttempts(db, current);
          background(options.sendMail({ kind: "password-changed", to: current }, headers));
          return;
        }
        if (ctx.path.startsWith("/sign-in/") && ctx.context.newSession) {
          // 再验一次身份会新建会话，换下来的旧会话随手删掉。
          const { name } = ctx.context.authCookies.sessionToken;
          const old = await ctx.getSignedCookie(name, ctx.context.secret);
          if (old && old !== ctx.context.newSession.session.token) {
            await ctx.context.internalAdapter.deleteSession(old);
          }
        }
        const email = (ctx.body as { email?: unknown } | undefined)?.email;
        if (typeof email !== "string") return;
        if (ctx.path === "/sign-in/email" && ctx.context.newSession) {
          await clearSignInAttempts(db, email);
        }
        if (ctx.path === "/sign-up/email") background(welcome(email.toLowerCase(), headers));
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

  const readSession = (headers: Headers) =>
    auth.api.getSession({ headers, query: { disableRefresh: true } });

  return {
    handler: (request) => auth.handler(request),
    getConnectionRequest: (query) => readConnectionRequest(db, options.secret, query),
    listConnections: (userId) => listConnections(db, userId),
    removeConnection: (userId, id) => removeConnection(db, userId, id),
    withAgent: (request, handle) =>
      requireMcpAuth(
        auth,
        async (req, claims) => {
          const userId = claims.sub as UserId;
          if (await isConnected(db, userId, String(claims["azp"]))) return handle(req, userId);
          return Response.json(
            { error: "invalid_token", error_description: "This agent was disconnected" },
            {
              status: 401,
              headers: {
                "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${new URL("/.well-known/oauth-protected-resource/mcp", options.baseUrl).href}"`,
              },
            },
          );
        },
        { resource: agentResource, requiredScopes: [AGENT_SCOPE] },
      )(request),
    getUser: async (headers) => {
      const session = await readSession(headers);
      if (!session) return null;
      const { id, email, name, image } = session.user;
      return { id: id as UserId, email, name, image: image ?? null };
    },
    getAccount: async (headers) => {
      const session = await readSession(headers);
      if (!session) return null;
      const { id, email, name, image, occupation } = session.user;
      // 两次查询之间可能正好退出登录，这时当作没登录。
      const accounts = await auth.api.listUserAccounts({ headers }).catch((err: unknown) => {
        if (err instanceof APIError && err.statusCode === 401) return null;
        throw err;
      });
      if (!accounts) return null;
      return {
        id: id as UserId,
        email,
        name,
        image: image ?? null,
        occupation: occupation ?? "",
        hasPassword: accounts.some((account) => account.providerId === "credential"),
        linked: accounts
          .filter((account) => account.providerId !== "credential")
          .map((account) => ({ id: account.id, provider: account.providerId })),
      };
    },
  };
}
