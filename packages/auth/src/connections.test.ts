import { createHash, randomBytes } from "node:crypto";
import { oauthRefreshTokens } from "@whimview/db/schema/identity";
import { createTestDatabase, type TestDatabase } from "@whimview/db/testing";
import type { UserId } from "@whimview/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type Auth, createAuth } from "./index.ts";

const BASE = "http://localhost:3000";
const RESOURCE = `${BASE}/mcp`;
const CALLBACK = "http://127.0.0.1:43110/callback";
const random = () => randomBytes(24).toString("base64url");
const [email, password] = ["agent-owner@example.com", random()];

let t: TestDatabase;
let auth: Auth;
let code = "";
const errors: unknown[] = [];

beforeAll(async () => {
  t = await createTestDatabase();
  auth = createAuth({
    db: t.db,
    baseUrl: BASE,
    secret: random() + random(),
    sendMail: async (mail) => {
      if ("code" in mail) code = mail.code;
    },
    onError: (error) => errors.push(error),
    isPasswordLeaked: async () => false,
  });
  await send("/api/auth/sign-up/email", { email, password, name: "Lin" });
  await vi.waitFor(() => expect(code).not.toBe(""));
  await send("/api/auth/email-otp/reset-password", { email, otp: code, password });
});
afterAll(async () => {
  await t.close();
  expect(errors).toEqual([]);
});

let ip = 0;
async function send(path: string, body?: object | URLSearchParams, cookie = "") {
  const form = body instanceof URLSearchParams;
  const response = await auth.handler(
    new Request(new URL(path, BASE), {
      method: body ? "POST" : "GET",
      headers: {
        ...(body && !form && { "content-type": "application/json" }),
        // 令牌接口由 Agent 直接调用，不带 Origin。
        ...(!form && { origin: BASE }),
        ...(cookie && { cookie }),
        accept: "application/json",
        "cf-connecting-ip": `10.1.0.${ip++ & 255}`,
      },
      ...(body && { body: form ? body : JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  const json = (text.startsWith("{") ? JSON.parse(text) : {}) as Record<string, string>;
  return {
    status: response.status,
    json,
    location: response.headers.get("location") ?? json["url"] ?? "",
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}

const callAgent = (token?: string) =>
  auth.withAgent(
    new Request(RESOURCE, {
      method: "POST",
      headers: { ...(token && { authorization: `Bearer ${token}` }) },
    }),
    async (_request, userId) => Response.json({ userId }),
  );

/** Agent 登记自己并打开授权页，返回跳转到的地址。 */
async function start(cookie = "") {
  const verifier = random() + random();
  const registered = await send("/api/auth/oauth2/register", {
    client_name: "Claude Code",
    redirect_uris: [CALLBACK],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
  expect(registered.json["client_id"]).toBeTypeOf("string");
  const clientId = registered.json["client_id"] as string;
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    scope: "designs offline_access",
    state: "s1",
    resource: RESOURCE,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  const opened = await send(`/api/auth/oauth2/authorize?${query.toString()}`, undefined, cookie);
  return { clientId, verifier, page: new URL(opened.location, BASE) };
}

const token = (fields: Record<string, string>) =>
  send("/api/auth/oauth2/token", new URLSearchParams({ resource: RESOURCE, ...fields }));

test("没有令牌：告诉 Agent 去哪里登录，按指引能找到授权接口", async () => {
  const refused = await callAgent();
  expect(refused.status).toBe(401);
  const metadata = /resource_metadata="([^"]+)"/.exec(
    refused.headers.get("www-authenticate") ?? "",
  )?.[1];
  const resource = await send(metadata ?? "");
  expect(resource.json).toMatchObject({
    resource: RESOURCE,
    authorization_servers: [`${BASE}/api/auth`],
  });
  const server = await send("/.well-known/oauth-authorization-server/api/auth");
  expect(server.json).toMatchObject({
    issuer: `${BASE}/api/auth`,
    authorization_endpoint: `${BASE}/api/auth/oauth2/authorize`,
    registration_endpoint: `${BASE}/api/auth/oauth2/register`,
  });
});

test("登录、同意、拿令牌、断开连接", async () => {
  const { clientId, verifier, page } = await start();
  expect(page.pathname).toBe("/sign-in");

  const oauth_query = page.search.slice(1);
  const signedIn = await send("/api/auth/sign-in/email", { email, password, oauth_query });
  const consent = new URL(signedIn.location, BASE);
  expect(consent.pathname).toBe("/consent");

  const query = consent.search.slice(1);
  expect(await auth.getConnectionRequest(query)).toEqual({
    name: "Claude Code",
    returnTo: "127.0.0.1:43110",
  });
  expect(await auth.getConnectionRequest(query.replace("s1", "s2"))).toBeNull();
  expect(await auth.getConnectionRequest("")).toBeNull();

  const agreed = await send(
    "/api/auth/oauth2/consent",
    { accept: true, oauth_query: query },
    signedIn.cookie,
  );
  const callback = new URL(agreed.location);
  expect(callback.origin + callback.pathname).toBe(CALLBACK);
  const issued = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    code: callback.searchParams.get("code") ?? "",
    code_verifier: verifier,
  });
  expect(issued.status).toBe(200);
  const access = issued.json["access_token"] as string;
  const refresh_token = issued.json["refresh_token"] as string;

  const user = await auth.getUser(new Headers({ cookie: signedIn.cookie }));
  const allowed = await callAgent(access);
  expect(await allowed.json()).toEqual({ userId: user?.id });

  const userId = user?.id as UserId;
  const [connection] = await auth.listConnections(userId);
  expect(connection?.name).toBe("Claude Code");
  expect(connection?.connectedAt).toBeInstanceOf(Date);

  // 别人断不开。
  await auth.removeConnection(crypto.randomUUID() as UserId, connection!.id);
  expect((await callAgent(access)).status).toBe(200);

  await auth.removeConnection(userId, connection!.id);
  expect(await auth.listConnections(userId)).toEqual([]);
  expect((await callAgent(access)).status).toBe(401);
  expect(await t.db.$count(oauthRefreshTokens)).toBe(0);
  const renewed = await token({ grant_type: "refresh_token", client_id: clientId, refresh_token });
  expect(renewed.status).toBeGreaterThanOrEqual(400);
});

test("已登录的人直接到同意页；拒绝就不发授权码", async () => {
  const signedIn = await send("/api/auth/sign-in/email", { email, password });
  const { page } = await start(signedIn.cookie);
  expect(page.pathname).toBe("/consent");
  const refused = await send(
    "/api/auth/oauth2/consent",
    { accept: false, oauth_query: page.search.slice(1) },
    signedIn.cookie,
  );
  const callback = new URL(refused.location);
  expect(callback.searchParams.get("error")).toBe("access_denied");
  expect(callback.searchParams.has("code")).toBe(false);
});

test("不能用网页会话直接换令牌", async () => {
  const signedIn = await send("/api/auth/sign-in/email", { email, password });
  expect((await send("/api/auth/token", undefined, signedIn.cookie)).status).toBe(404);
});
