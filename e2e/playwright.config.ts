import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./global-setup.ts";

const ci = Boolean(process.env["CI"]);

export default defineConfig({
  testDir: "tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: true,
  forbidOnly: ci,
  // 不自动重试：时好时坏的用例要修，不能靠重跑盖过去。
  retries: 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: BASE_URL, locale: "zh-CN", trace: "retain-on-failure" },
  // 本机直接用装好的 Chrome，CI 用 Playwright 自带的 Chromium。
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], ...(ci ? {} : { channel: "chrome" }) },
    },
    { name: "mobile", use: { ...devices["Pixel 7"], ...(ci ? {} : { channel: "chrome" }) } },
  ],
});
