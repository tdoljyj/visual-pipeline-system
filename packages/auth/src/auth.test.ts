import { randomBytes } from "node:crypto";
import { accounts, sessions, users, verifications } from "@whimview/db/schema/identity";
import { outboxEvents } from "@whimview/db/schema/kernel";
import { memberships } from "@whimview/db/schema/workspace";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type Auth, type AuthMail, createAuth } from "./index.ts";

const BASE = "http://localhost:3000";
const secret = () => randomBytes(12).toString("base64url");
const LEAKED = secret();

let t: TestDatabase;
let auth: Auth;
let mails: AuthMail[];
const errors: unknown[] = [];

beforeAll(async () => {
  t = await createTestDatabase();
  auth = createAuth({
    db: t.db,
    baseUrl: BASE,
    secret: randomBytes(32).toString("hex"),
    github: { clientId: "test", clientSecret: secret() },
    sendMail: async (mail) => void mails.push(mail),
    onError: (error) => errors.push(error),
    isPasswordLeaked: async (password) => password === LEAKED,
  });
});
beforeEach(() => {
  mails = [];
});
afterAll(async () => {
  await t.close();
  expect(errors).toEqual([]);
});

let ip = 0;
/** 每次换一个 IP，免得按 IP 的限流干扰别的用例。 */
async function post(
  path: string,
  body: object,
  init: { cookie?: string; ip?: string; forwarded?: string } = {},
) {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE,
        "cf-connecting-ip": init.ip ?? `10.0.${(ip >> 8) & 255}.${ip++ & 255}`,
        ...(init.cookie && { cookie: init.cookie }),
        ...(init.forwarded && { "x-forwarded-for": init.forwarded }),
      },
      body: JSON.stringify(body),
    }),
  );
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const json = (await response.json()) as Record<string, unknown> | null;
  return { status: response.status, code: json?.["code"], json, cookie, response };
}

const lastMail = (count: number) =>
  vi.waitFor(() => {
    expect(mails).toHaveLength(count);
    return mails[count - 1] as AuthMail & { code: string };
  });
const userOf = (cookie: string) => auth.getUser(new Headers({ cookie }));

async function signUp(email: string, password: string) {
  mails = [];
  expect((await post("/sign-up/email", { email, password, name: "Lin" })).status).toBe(200);
  const { code } = await lastMail(1);
  const activated = await post("/email-otp/reset-password", { email, otp: code, password });
  expect(activated.status).toBe(200);
}

test("注册、验证邮箱、登录、退出", async () => {
  const [email, password] = ["new@example.com", secret()];
  const created = await post("/sign-up/email", { email: "New@Example.com", password, name: " " });
  expect(created.status).toBe(200);
  expect(created.cookie).toBe("");
  expect(await lastMail(1)).toMatchObject({ kind: "verify-email", to: email });

  expect(await post("/sign-in/email", { email, password })).toMatchObject({
    status: 403,
    code: "EMAIL_NOT_VERIFIED",
  });
  const [stored] = await t.db.select().from(verifications);
  const code = (mails[0] as { code: string }).code;
  expect(stored?.value).not.toContain(code);
  expect((await post("/email-otp/reset-password", { email, otp: code, password })).status).toBe(
    200,
  );

  const signedIn = await post("/sign-in/email", { email, password });
  expect(signedIn.status).toBe(200);
  expect(signedIn.response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
  expect(await userOf(signedIn.cookie)).toMatchObject({ email, name: "new" });

  const [user] = await t.db.select().from(users).where(eq(users.email, email));
  expect(user).toMatchObject({ emailVerified: true, region: "global" });
  expect(await t.db.$count(memberships, eq(memberships.userId, user!.id))).toBe(1);
  const [account] = await t.db.select().from(accounts).where(eq(accounts.userId, user!.id));
  expect(account?.password).not.toContain(password);

  expect((await post("/sign-out", {}, { cookie: signedIn.cookie })).status).toBe(200);
  expect(await userOf(signedIn.cookie)).toBeNull();
});

test("别人先用这个邮箱注册，他填的密码不会生效", async () => {
  const email = "victim@example.com";
  const [theirs, mine] = [secret(), secret()];
  await post("/sign-up/email", { email, password: theirs, name: "Mallory" });
  await lastMail(1);
  await signUp(email, mine);
  expect((await post("/sign-in/email", { email, password: theirs })).status).toBe(401);
  expect((await post("/sign-in/email", { email, password: mine })).status).toBe(200);
});

test("已有账号再注册：回答和新注册一样，只发提醒邮件，密码不变", async () => {
  const [email, password] = ["exists@example.com", secret()];
  await signUp(email, password);
  mails = [];
  const again = await post("/sign-up/email", { email, password: secret(), name: "X" });
  const fresh = await post("/sign-up/email", {
    email: "fresh@example.com",
    password: secret(),
    name: "X",
  });
  expect(again.status).toBe(fresh.status);
  const keys = (r: typeof again) => Object.keys(r.json?.["user"] as object).toSorted();
  expect(keys(again)).toEqual(keys(fresh));
  await lastMail(2);
  expect(mails).toContainEqual({ kind: "account-exists", to: email });
  expect((await post("/sign-in/email", { email, password })).status).toBe(200);
});

test("找回密码：旧密码和旧会话失效；没注册的邮箱不发信也看不出来", async () => {
  const [email, before, after] = ["reset@example.com", secret(), secret()];
  await signUp(email, before);
  const old = await post("/sign-in/email", { email, password: before });
  mails = [];
  const asked = await post("/email-otp/request-password-reset", { email });
  const unknown = await post("/email-otp/request-password-reset", { email: "no@example.com" });
  expect(unknown.json).toEqual(asked.json);
  const mail = await lastMail(1);
  expect(mail).toMatchObject({ kind: "reset-password", to: email });

  const reset = { email, otp: mail.code, password: after };
  expect((await post("/email-otp/reset-password", { ...reset, otp: "000000x" })).status).toBe(400);
  expect((await post("/email-otp/reset-password", reset)).status).toBe(200);
  expect((await post("/email-otp/reset-password", reset)).status).toBe(400);
  expect(await userOf(old.cookie)).toBeNull();
  expect((await post("/sign-in/email", { email, password: before })).status).toBe(401);
  expect((await post("/sign-in/email", { email, password: after })).status).toBe(200);
});

test("验证码登录：首次自动建账号和个人工作区", async () => {
  const email = "code@example.com";
  await post("/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { kind, code } = await lastMail(1);
  expect(kind).toBe("sign-in");
  const signedIn = await post("/sign-in/email-otp", { email, otp: code });
  expect(await userOf(signedIn.cookie)).toMatchObject({ email, name: "code" });
  const [user] = await t.db.select().from(users).where(eq(users.email, email));
  expect(await t.db.$count(memberships, eq(memberships.userId, user!.id))).toBe(1);
  expect(await t.db.$count(outboxEvents, eq(outboxEvents.type, "identity.user_registered"))).toBe(
    await t.db.$count(users),
  );
});

test("拒绝泄露过的密码和太短的密码", async () => {
  const email = "weak@example.com";
  const attempt = (password: string) => post("/sign-up/email", { email, password, name: "W" });
  expect(await attempt(LEAKED)).toMatchObject({ status: 400, code: "PASSWORD_COMPROMISED" });
  expect(await attempt("short")).toMatchObject({ status: 400, code: "PASSWORD_TOO_SHORT" });
  expect(await t.db.$count(users, eq(users.email, email))).toBe(0);
});

test("按账号限流：换 IP 也没用，重设密码后恢复", async () => {
  const [email, password] = ["brute@example.com", secret()];
  await signUp(email, password);
  for (let i = 0; i < 10; i++) {
    expect((await post("/sign-in/email", { email, password: "wrong-guess" })).status).toBe(401);
  }
  expect(await post("/sign-in/email", { email: "Brute@example.com", password })).toMatchObject({
    status: 429,
    code: "TOO_MANY_ATTEMPTS",
  });
  mails = [];
  await post("/email-otp/request-password-reset", { email });
  const { code } = await lastMail(1);
  await post("/email-otp/reset-password", { email, otp: code, password });
  expect((await post("/sign-in/email", { email, password })).status).toBe(200);
});

test("按 IP 限流", async () => {
  const guess = (i: number) =>
    post(
      "/sign-in/email",
      { email: `x${i}@example.com`, password: "guess-guess" },
      { ip: "9.9.9.9" },
    );
  for (let i = 0; i < 10; i++) expect((await guess(i)).status).toBe(401);
  expect((await guess(10)).status).toBe(429);
});

test("伪造 x-forwarded-for 绕不过限流，也连累不到别人", async () => {
  const guess = (i: number, ip: string) =>
    post(
      "/sign-in/email",
      { email: `y${i}@example.com`, password: "guess-guess" },
      { ip, forwarded: `8.8.8.${i}, ${ip}` },
    );
  for (let i = 0; i < 10; i++) expect((await guess(i, "9.9.9.8")).status).toBe(401);
  expect((await guess(10, "9.9.9.8")).status).toBe(429);
  expect((await guess(11, "9.9.9.7")).status).toBe(401);
});

test("会话 30 天，用着自动顺延，过期失效；注销的账号登不进去", async () => {
  const [email, password] = ["stay@example.com", secret()];
  await signUp(email, password);
  const { cookie, response } = await post("/sign-in/email", { email, password });
  expect(response.headers.get("set-cookie")).toMatch(/Max-Age=2592000/i);
  const [user] = await t.db.select().from(users).where(eq(users.email, email));
  const mine = eq(sessions.userId, user!.id);
  const days = (n: number) => new Date(Date.now() + n * 86_400_000);
  const expiry = async () => (await t.db.select().from(sessions).where(mine))[0]!.expiresAt;

  await t.db
    .update(sessions)
    .set({ expiresAt: days(5) })
    .where(mine);
  const refreshed = await auth.handler(
    new Request(`${BASE}/api/auth/get-session`, { headers: { cookie } }),
  );
  expect(refreshed.headers.get("set-cookie")).toMatch(/Max-Age=2592000/i);
  expect((await expiry()).getTime()).toBeGreaterThan(days(29).getTime());

  await t.db
    .update(sessions)
    .set({ expiresAt: days(-1) })
    .where(mine);
  expect(await userOf(cookie)).toBeNull();

  await t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, user!.id));
  expect((await post("/sign-in/email", { email, password })).status).toBe(401);
});

test("别的网站发来的请求被拒", async () => {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: "https://evil.example", cookie: "whimview.session_token=x" },
    }),
  );
  expect(response.status).toBe(403);
  expect(String(errors.pop())).toContain("evil.example");
});

const accountOf = (cookie: string) => auth.getAccount(new Headers({ cookie }));
const idOf = async (cookie: string) => (await userOf(cookie))!.id;

/** 注册并登录，返回登录后的 Cookie；邮件清空。 */
async function member(email: string, password = secret()) {
  await signUp(email, password);
  const { cookie } = await post("/sign-in/email", { email, password });
  mails = [];
  return { email, password, cookie };
}

/** 只用验证码登录，没有密码。 */
async function memberWithoutPassword(email: string) {
  await post("/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { code } = await lastMail(1);
  const { cookie } = await post("/sign-in/email-otp", { email, otp: code });
  mails = [];
  return cookie;
}

/** 让这个人的会话看起来是 11 分钟前登录的。 */
async function age(cookie: string) {
  await t.db
    .update(sessions)
    .set({ createdAt: new Date(Date.now() - 11 * 60_000) })
    .where(eq(sessions.userId, await idOf(cookie)));
}

async function linkGithub(cookie: string) {
  const id = crypto.randomUUID();
  await t.db.insert(accounts).values({
    id,
    userId: await idOf(cookie),
    providerId: "github",
    accountId: id,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

test("改密码：要当前密码，别处的登录失效，并发通知", async () => {
  const { email, password, cookie } = await member("change-pw@example.com");
  const other = await post("/sign-in/email", { email, password });
  const next = secret();
  const change = (currentPassword: string, newPassword: string) =>
    post(
      "/change-password",
      { currentPassword, newPassword, revokeOtherSessions: true },
      { cookie },
    );
  expect(await change("wrong-guess", next)).toMatchObject({ code: "INVALID_PASSWORD" });
  expect(await change(password, LEAKED)).toMatchObject({ code: "PASSWORD_COMPROMISED" });
  expect(mails).toEqual([]);

  const changed = await change(password, next);
  expect(changed.status).toBe(200);
  expect(await lastMail(1)).toEqual({ kind: "password-changed", to: email });
  expect(await userOf(changed.cookie)).toMatchObject({ email });
  expect(await userOf(other.cookie)).toBeNull();
  expect((await post("/sign-in/email", { email, password })).status).toBe(401);
  expect((await post("/sign-in/email", { email, password: next })).status).toBe(200);
});

test("改密码时猜当前密码，和登录共用次数限制", async () => {
  const { email, password, cookie } = await member("guess-pw@example.com");
  const body = { currentPassword: "wrong-guess", newPassword: secret() };
  for (let i = 0; i < 10; i++) {
    expect((await post("/change-password", body, { cookie })).status).toBe(400);
  }
  const blocked = { status: 429, code: "TOO_MANY_ATTEMPTS" };
  expect(await post("/change-password", body, { cookie })).toMatchObject(blocked);
  expect(await post("/sign-in/email", { email, password })).toMatchObject(blocked);
});

test("没有密码的人设密码：登录太久要再验一次，验完换掉旧会话", async () => {
  const email = "set-pw@example.com";
  const cookie = await memberWithoutPassword(email);
  expect(await accountOf(cookie)).toMatchObject({ hasPassword: false, linked: [] });
  const newPassword = secret();
  expect((await post("/set-password", { newPassword })).status).toBe(401);

  await age(cookie);
  expect(await post("/set-password", { newPassword }, { cookie })).toMatchObject({
    status: 403,
    code: "SESSION_NOT_FRESH",
  });
  await post("/email-otp/send-verification-otp", { email, type: "sign-in" }, { cookie });
  const { code } = await lastMail(1);
  const again = await post("/sign-in/email-otp", { email, otp: code }, { cookie });
  expect(await userOf(cookie)).toBeNull();
  mails = [];

  const set = (password: string) =>
    post("/set-password", { newPassword: password }, { cookie: again.cookie });
  expect(await set(LEAKED)).toMatchObject({ code: "PASSWORD_COMPROMISED" });
  expect(await set("short")).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
  expect((await set(newPassword)).status).toBe(200);
  expect(await lastMail(1)).toEqual({ kind: "password-changed", to: email });
  expect(await accountOf(again.cookie)).toMatchObject({ hasPassword: true });
  expect(await set(secret())).toMatchObject({ status: 400, code: "PASSWORD_ALREADY_SET" });
  expect((await post("/sign-in/email", { email, password: newPassword })).status).toBe(200);
});

test("改邮箱：验证码发到新邮箱，改完通知旧邮箱", async () => {
  const { email, password, cookie } = await member("old-mail@example.com");
  const newEmail = "new-mail@example.com";
  const ask = (to: string) => post("/email-otp/request-email-change", { newEmail: to }, { cookie });
  await age(cookie);
  expect(await ask(newEmail)).toMatchObject({ status: 403, code: "SESSION_NOT_FRESH" });
  const fresh = await post("/sign-in/email", { email, password }, { cookie });
  const send = (path: string, body: object) => post(path, body, { cookie: fresh.cookie });

  expect((await send("/email-otp/request-email-change", { newEmail })).status).toBe(200);
  const mail = await lastMail(1);
  expect(mail).toMatchObject({ kind: "change-email", to: newEmail });
  expect((await send("/email-otp/change-email", { newEmail, otp: "000000x" })).status).toBe(400);
  expect(await userOf(fresh.cookie)).toMatchObject({ email });
  expect((await send("/email-otp/change-email", { newEmail, otp: mail.code })).status).toBe(200);
  await lastMail(2);
  expect(mails[1]).toEqual({ kind: "email-changed", to: email });
  expect(await userOf(fresh.cookie)).toMatchObject({ email: newEmail });
  expect((await post("/sign-in/email", { email, password })).status).toBe(401);
  expect((await post("/sign-in/email", { email: newEmail, password })).status).toBe(200);
});

test("改成别人的邮箱：不发信，也改不了", async () => {
  await member("taken@example.com");
  const { email, cookie } = await member("wants-taken@example.com");
  const newEmail = "taken@example.com";
  await post("/email-otp/request-email-change", { newEmail }, { cookie });
  const tried = await post("/email-otp/change-email", { newEmail, otp: "123456" }, { cookie });
  expect(tried.status).toBe(400);
  expect(mails).toEqual([]);
  expect(await userOf(cookie)).toMatchObject({ email });
});

test("个人资料：昵称不能空，职业可以清空，头像不能填外链", async () => {
  const { cookie } = await member("profile@example.com");
  const save = (body: object) => post("/update-user", body, { cookie });
  expect((await save({ name: "  林  ", occupation: " 设计师 " })).status).toBe(200);
  expect(await accountOf(cookie)).toMatchObject({ name: "林", occupation: "设计师" });
  expect((await save({ occupation: "" })).status).toBe(200);
  expect(await accountOf(cookie)).toMatchObject({ name: "林", occupation: "" });
  expect((await save({ name: "x".repeat(200) })).status).toBe(200);
  expect((await accountOf(cookie))?.name).toHaveLength(80);
  expect(await save({ name: " " })).toMatchObject({ status: 400, code: "NAME_REQUIRED" });
  expect(await save({ image: "https://evil.example/a.png" })).toMatchObject({
    status: 400,
    code: "IMAGE_NOT_ALLOWED",
  });
});

test("绑定第三方账号要先验证身份", async () => {
  const { cookie } = await member("link@example.com");
  const link = () =>
    post("/link-social", { provider: "github", callbackURL: "/account/security" }, { cookie });
  const started = await link();
  expect(started.status).toBe(200);
  expect(started.json?.["url"]).toMatch(/^https:\/\/github\.com\//);
  await age(cookie);
  expect(await link()).toMatchObject({ status: 403, code: "SESSION_NOT_FRESH" });
});

test("解绑：要先验证身份，最后一种登录方式不让解", async () => {
  const { cookie } = await member("unlink@example.com");
  const id = await linkGithub(cookie);
  expect((await accountOf(cookie))?.linked).toEqual([{ id, provider: "github" }]);
  const unlink = (accountId: string, as = cookie) =>
    post("/unlink-account", { providerId: "github", accountId }, { cookie: as });
  expect((await unlink(id)).status).toBe(200);
  expect((await accountOf(cookie))?.linked).toEqual([]);

  const again = await linkGithub(cookie);
  await age(cookie);
  expect(await unlink(again)).toMatchObject({ status: 403, code: "SESSION_NOT_FRESH" });

  const only = await memberWithoutPassword("only-github@example.com");
  expect(await unlink(await linkGithub(only), only)).toMatchObject({
    status: 400,
    code: "FAILED_TO_UNLINK_LAST_ACCOUNT",
  });
});

test("读账号资料时正好退出登录，当作没登录，不报错", async () => {
  const { email, password } = await member("race@example.com");
  for (let round = 0; round < 12; round++) {
    const { cookie } = await post("/sign-in/email", { email, password });
    const signOut = post("/sign-out", {}, { cookie });
    const reads = Array.from({ length: 6 }, async (_, i) => {
      await new Promise((done) => setTimeout(done, i));
      return accountOf(cookie);
    });
    for (const account of await Promise.all(reads)) {
      expect(account === null || account.email === email).toBe(true);
    }
    await signOut;
    expect(await accountOf(cookie)).toBeNull();
  }
});
