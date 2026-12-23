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
async function post(path: string, body: object, init: { cookie?: string; ip?: string } = {}) {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE,
        "x-forwarded-for": init.ip ?? `10.0.${(ip >> 8) & 255}.${ip++ & 255}`,
        ...(init.cookie && { cookie: init.cookie }),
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
