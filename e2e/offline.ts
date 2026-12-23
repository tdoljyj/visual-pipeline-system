import { createHash } from "node:crypto";
import { LEAKED_PASSWORD } from "./leaked-password.ts";

// 由 global-setup.ts 预加载进网站进程：测试不连外网，否则对方慢一点用例就时好时坏。
const realFetch = globalThis.fetch;
const leaked = createHash("sha1").update(LEAKED_PASSWORD).digest("hex").toUpperCase();

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "api.pwnedpasswords.com") {
    const found = url.pathname === `/range/${leaked.slice(0, 5)}`;
    return Promise.resolve(new Response(found ? `${leaked.slice(5)}:1` : ""));
  }
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init);
  return Promise.reject(new Error(`端到端测试不连外网：${url.host}`));
};
