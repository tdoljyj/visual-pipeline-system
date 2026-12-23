import { randomInt } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  Client,
  type OAuthClientProvider,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import { BASE_URL } from "./global-setup.ts";

/** 像真的 Agent 那样连接：在本机开一个回调地址，等用户在浏览器里同意。 */
export async function startAgent(name: string) {
  let received: (params: URLSearchParams) => void = () => undefined;
  const callback = new Promise<URLSearchParams>((resolve) => (received = resolve));
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response
      .setHeader("content-type", "text/html; charset=utf-8")
      .end("<h1>可以回到 Agent 了</h1>");
    if (url.pathname === "/callback") received(url.searchParams);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const redirectUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`;

  let information: Awaited<ReturnType<OAuthClientProvider["clientInformation"]>>;
  let tokens: Awaited<ReturnType<OAuthClientProvider["tokens"]>>;
  let verifier = "";
  let signInUrl = "";
  const authProvider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: {
      client_name: name,
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    clientInformation: () => information,
    saveClientInformation: (value) => void (information = value),
    tokens: () => tokens,
    saveTokens: (value) => void (tokens = value),
    redirectToAuthorization: (url) => void (signInUrl = url.href),
    saveCodeVerifier: (value) => void (verifier = value),
    codeVerifier: () => verifier,
  };

  // 和用例里的浏览器一样，用自己的 IP，不撞次数限制。
  const ip = ["10", ...Array.from({ length: 3 }, () => randomInt(1, 255))].join(".");
  const newTransport = () =>
    new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
      authProvider,
      fetch: (url, init) => {
        const headers = new Headers(init?.headers);
        headers.set("cf-connecting-ip", ip);
        return fetch(url, { ...init, headers });
      },
    });
  const newClient = () => new Client({ name, version: "1.0.0" });

  const first = newTransport();
  const refused: unknown = await newClient()
    .connect(first)
    .then(
      () => undefined,
      (error: unknown) => error,
    );
  if (!(refused instanceof UnauthorizedError)) {
    server.close();
    throw new Error("没登录就该被要求去登录", { cause: refused });
  }

  const client = newClient();
  return {
    /** 要用户在浏览器里打开的地址。 */
    signInUrl,
    /** 等用户答复；拒绝时返回错误码，同意就连上。 */
    async finish(): Promise<string | null> {
      const params = await callback;
      const error = params.get("error");
      if (error) return error;
      await first.finishAuth(params);
      await client.connect(newTransport());
      return null;
    },
    async call<T>(tool: string, args: Record<string, unknown>): Promise<T> {
      const result = await client.callTool({ name: tool, arguments: args });
      const [content] = result.content;
      if (content?.type !== "text") throw new Error("没有文字结果");
      if (result.isError) throw new Error(content.text);
      return JSON.parse(content.text) as T;
    },
    async close() {
      await client.close();
      server.closeAllConnections();
      server.close();
    },
  };
}
