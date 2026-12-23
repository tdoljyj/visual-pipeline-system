import path from "node:path";
import { expect, test } from "@playwright/test";
import { addExpiredEvent, databaseUrl } from "../database.ts";
import { runDailyCleanup } from "../workerd.ts";

const worker = path.resolve(import.meta.dirname, "../../apps/worker");

test("每日清理能在 Workers 环境里跑完，并删掉过期的旧事件", async () => {
  const exists = await addExpiredEvent();
  expect(await exists()).toBe(true);
  expect(await runDailyCleanup(worker, databaseUrl())).toBe("ok");
  expect(await exists()).toBe(false);
});

test("网页和接口都带安全响应头", async ({ request }) => {
  for (const url of ["/", "/sign-in", "/api/readyz"]) {
    const headers = (await request.get(url)).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["strict-transport-security"]).toBeTruthy();
    expect(headers["x-powered-by"]).toBeUndefined();
  }
});
