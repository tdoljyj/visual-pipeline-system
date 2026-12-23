import { expect } from "@playwright/test";
import { newAccount, signOut, signUp, submit, test } from "../account.ts";
import { startAgent } from "../agent.ts";
import { expectSound } from "../sound.ts";

test("在 Agent 里连接：登录、同意、出设计，断开后不能再用", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await signOut(page);

  const agent = await startAgent("测试 Agent");
  try {
    // 没登录就先登录，登录后接着去同意页。
    await page.goto(agent.signInUrl);
    await page.getByLabel("邮箱").fill(account.email);
    await page.getByLabel("密码").fill(account.password);
    await submit(page, "登录");
    await expect(page.getByRole("heading", { level: 1, name: "连接到 Whimview" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("测试 Agent");
    await expectSound(page);
    await submit(page, "同意连接");
    await expect(page.getByText("可以回到 Agent 了")).toBeVisible();
    expect(await agent.finish()).toBeNull();

    const file = await agent.call<{ id: string; url: string }>("create_file", { name: "登录" });
    const text = (content: string) => ({
      type: "text",
      text: content,
      x: 40,
      y: 40,
      width: 300,
      height: 40,
    });
    await agent.call("add_artboard", {
      fileId: file.id,
      name: "登录页",
      device: "mobile",
      children: [text("欢迎回来")],
    });
    await page.goto(file.url);
    const canvas = page.getByLabel("画布", { exact: true });
    await expect(canvas.getByText("欢迎回来")).toBeVisible();

    // 画布开着时，Agent 新放的会自己出现。
    await agent.call("add_artboard", {
      fileId: file.id,
      name: "首页",
      device: "mobile",
      children: [text("今天做什么")],
    });
    await expect(canvas.getByText("今天做什么")).toBeAttached({ timeout: 10_000 });

    await page.goto("/account/connections");
    await expect(page.getByRole("heading", { name: "连接 Agent" }).first()).toBeVisible();
    await expectSound(page);
    await page.getByRole("button", { name: "断开 测试 Agent" }).click();
    await expect(page.getByText("已断开 测试 Agent")).toBeVisible();
    await expect(page.getByText("还没有连接任何 Agent。")).toBeVisible();
    await expect(agent.call("list_files", {})).rejects.toThrow();
  } finally {
    await agent.close();
  }
});

test("拒绝连接：Agent 拿不到访问权限", async ({ page }) => {
  await signUp(page, newAccount());
  const agent = await startAgent("测试 Agent");
  try {
    await page.goto(agent.signInUrl);
    await submit(page, "拒绝");
    await expect(page.getByText("可以回到 Agent 了")).toBeVisible();
    expect(await agent.finish()).toBe("access_denied");
    await page.goto("/account/connections");
    await expect(page.getByText("还没有连接任何 Agent。")).toBeVisible();
  } finally {
    await agent.close();
  }
});
