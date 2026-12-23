import { randomInt, randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { waitForCode } from "./mail.ts";

/** 每个用例用自己的 IP，不会互相撞上按 IP 的次数限制。 */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const ip = ["10", ...Array.from({ length: 3 }, () => randomInt(1, 255))].join(".");
    await use({ "cf-connecting-ip": ip });
  },
});

export const newAccount = () => {
  const name = `u${randomUUID().slice(0, 8)}`;
  return { name, email: `${name}@example.com`, password: `pw-${randomUUID()}` };
};
export type Account = ReturnType<typeof newAccount>;

export const submit = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true }).click();

export async function fillSignUp(page: Page, { email, password }: Account) {
  await page.goto("/sign-up");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("设置密码").fill(password);
  await submit(page, "注册");
  await expect(page.getByRole("heading", { level: 1, name: "查收验证码" })).toBeVisible();
}

export async function fillCode(page: Page, code: string, button: string) {
  await page.getByLabel("邮件里的验证码").fill(code);
  await submit(page, button);
}

export async function signUp(page: Page, account: Account) {
  await fillSignUp(page, account);
  await fillCode(page, await waitForCode(account.email), "完成注册");
  await expectSignedIn(page, account);
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await submit(page, "登录");
}

/** 登录后停在自己的工作区。 */
export const WORKSPACE_URL = /\/[a-z0-9-]+-[0-9a-f]{8}$/;

export async function expectSignedIn(page: Page, { name }: Account) {
  await expect(page.getByRole("banner").getByText(name)).toBeVisible();
  await expect(page).toHaveURL(WORKSPACE_URL);
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toBeVisible();
}
