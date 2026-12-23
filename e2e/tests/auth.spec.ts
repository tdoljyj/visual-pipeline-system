import { randomInt, randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";
import { waitForCode, waitForMail } from "../mail.ts";
import { expectSound } from "../sound.ts";

/** 每个用例用自己的 IP，不会互相撞上按 IP 的次数限制。 */
const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const ip = ["10", ...Array.from({ length: 3 }, () => randomInt(1, 255))].join(".");
    await use({ "x-forwarded-for": ip });
  },
});

const newAccount = () => {
  const name = `u${randomUUID().slice(0, 8)}`;
  return { name, email: `${name}@example.com`, password: `pw-${randomUUID()}` };
};
type Account = ReturnType<typeof newAccount>;

const submit = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true }).click();

async function fillSignUp(page: Page, { email, password }: Account) {
  await page.goto("/sign-up");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("设置密码").fill(password);
  await submit(page, "注册");
  await expect(page.getByRole("heading", { level: 1, name: "查收验证码" })).toBeVisible();
}

async function fillCode(page: Page, code: string, button: string) {
  await page.getByLabel("邮件里的验证码").fill(code);
  await submit(page, button);
}

async function signUp(page: Page, account: Account) {
  await fillSignUp(page, account);
  await fillCode(page, await waitForCode(account.email), "完成注册");
  await expectSignedIn(page, account);
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await submit(page, "登录");
}

async function expectSignedIn(page: Page, { name }: Account) {
  await expect(page.getByRole("banner").getByText(name)).toBeVisible();
  await expect(page).toHaveURL("/");
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "登录" })).toBeVisible();
}

test("注册、退出、用密码登录，登录后不再显示登录页", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await expectSound(page);
  await signOut(page);
  await signIn(page, account.email, account.password);
  await expectSignedIn(page, account);
  await page.reload();
  await expectSignedIn(page, account);
  await page.goto("/sign-in");
  await expect(page).toHaveURL("/");
});

test("忘记密码：重设后直接登录，旧密码失效", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await signOut(page);

  await page.goto("/sign-in");
  await page.getByRole("link", { name: "忘记密码" }).click();
  // 登录页也有“邮箱”，等真正换页了再填。
  await expect(page.getByRole("heading", { level: 1, name: "找回密码" })).toBeVisible();
  await page.getByLabel("邮箱").fill(account.email);
  await submit(page, "发送验证码");
  await page.getByLabel("设置密码").fill(`new-${account.password}`);
  await fillCode(page, await waitForCode(account.email, 2), "设置新密码并登录");
  await expectSignedIn(page, account);

  await signOut(page);
  await signIn(page, account.email, account.password);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("邮箱或密码不对。");
});

test("用邮箱验证码登录，填错能改，重新发送后用新的", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await signOut(page);

  await page.goto("/sign-in");
  await submit(page, "改用邮箱验证码登录");
  await page.getByLabel("邮箱").fill(account.email);
  await submit(page, "发送验证码");
  const first = await waitForCode(account.email, 2);
  const code = page.getByLabel("邮件里的验证码");
  await fillCode(page, first === "000000" ? "000001" : "000000", "登录");
  await expect(page.getByText("验证码不对，请对照最新一封邮件。")).toBeVisible();
  await expect(code).toBeFocused();
  await expectSound(page);

  await submit(page, "重新发送");
  await expect(page.getByRole("status")).toContainText("已重新发送");
  await fillCode(page, await waitForCode(account.email, 3), "登录");
  await expectSignedIn(page, account);
});

test("注册后没填验证码：下次用密码登录会补发，接着完成激活", async ({ page }) => {
  const account = newAccount();
  await fillSignUp(page, account);
  await waitForCode(account.email);
  await signIn(page, account.email, account.password);
  await fillCode(page, await waitForCode(account.email, 2), "完成注册");
  await expectSignedIn(page, account);
});

test("用已注册的邮箱再注册：页面看不出区别，邮件提醒去登录", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await signOut(page);
  await fillSignUp(page, { ...account, password: `other-${account.password}` });
  const mail = await waitForMail(account.email, 2);
  expect(mail.text).toContain("/sign-in");
  expect(mail.subject).not.toMatch(/\d{6}/);
});

test("填错时标在对应的输入框上，并移过去焦点", async ({ page }) => {
  await page.goto("/sign-up");
  await submit(page, "注册");
  const email = page.getByLabel("邮箱");
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await email.fill("a@example.com");
  await page.getByLabel("设置密码").fill("1234567");
  await submit(page, "注册");
  await expect(page.getByLabel("设置密码")).toBeFocused();
  await expect(page.getByText("密码太短，至少要 8 个字符。")).toBeVisible();
  await expectSound(page);
});

test("第三方登录退回来时说明原因", async ({ page }) => {
  await page.goto("/sign-in?error=account_not_linked");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("这个邮箱已经有账号了");
  await expect(page.getByRole("button", { name: "用 GitHub 继续" })).toBeVisible();
  await expect(page.getByRole("button", { name: "用 Google 继续" })).toBeHidden();
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    for (const path of ["/sign-in", "/sign-up", "/forgot-password"]) {
      test(`${path} 的排版和无障碍`, async ({ page }) => {
        await page.goto(path);
        // 页面脚本接管后按钮才可用。
        await expect(page.locator("button[type=submit]")).toBeEnabled();
        await expectSound(page);
      });
    }
  });
}
