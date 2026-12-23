import { expect, type Page } from "@playwright/test";
import {
  expectSignedIn,
  fillCode,
  newAccount,
  signIn,
  signOut,
  signUp,
  submit,
  test,
  type Account,
} from "../account.ts";
import { ageSessions, linkGithub } from "../database.ts";
import { waitForCode, waitForMail } from "../mail.ts";
import { expectSound } from "../sound.ts";

const dialog = (page: Page) => page.getByRole("dialog", { name: "确认是你本人" });
const main = (page: Page) => page.getByRole("main");

/** 用邮箱验证码直接登录：新邮箱会建一个没有密码的账号。 */
async function signUpWithoutPassword(page: Page, account: Account) {
  await page.goto("/sign-in");
  await submit(page, "改用邮箱验证码登录");
  await page.getByLabel("邮箱").fill(account.email);
  await submit(page, "发送验证码");
  await fillCode(page, await waitForCode(account.email), "登录");
  await expectSignedIn(page, account);
}

test("没登录打开账号设置会去登录页", async ({ page }) => {
  for (const path of ["/account", "/account/security"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/sign-in");
  }
});

test("改昵称和职业，页头跟着变，刷新后还在", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await page.getByRole("banner").getByRole("link", { name: account.name }).click();
  await expect(page).toHaveURL("/account");

  const name = page.getByLabel("昵称");
  await name.fill("  ");
  await submit(page, "保存");
  await expect(name).toBeFocused();
  await expect(page.getByText("请填写昵称。")).toBeVisible();

  await name.fill("小满");
  await page.getByLabel("职业").fill("产品设计师");
  await submit(page, "保存");
  await expect(page.getByText("已保存。")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "小满" })).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue("小满");
  await expect(page.getByLabel("职业")).toHaveValue("产品设计师");
});

test("改密码：当前密码填错标在输入框上，改完用新密码登录", async ({ page }) => {
  const account = newAccount();
  const password = `new-${account.password}`;
  await signUp(page, account);
  await page.goto("/account/security");

  const current = page.getByLabel("当前密码");
  await current.fill("wrong-password");
  await page.getByLabel("新密码").fill(password);
  await submit(page, "修改密码");
  await expect(page.getByText("当前密码不对。")).toBeVisible();
  await expect(current).toBeFocused();

  await current.fill(account.password);
  await submit(page, "修改密码");
  await expect(page.getByText("密码已修改，其他设备已退出登录。")).toBeVisible();
  await expect(current).toHaveValue("");

  await signOut(page);
  await signIn(page, account.email, password);
  await expectSignedIn(page, account);
});

test("登录久了改邮箱：先确认身份，再验证新邮箱，之后用新邮箱登录", async ({ page }) => {
  const account = newAccount();
  const next = newAccount().email;
  await signUp(page, account);
  await ageSessions(account.email);
  await page.goto("/account/security");
  await page.getByLabel("新邮箱").fill(next);

  await submit(page, "发送验证码");
  await dialog(page).getByRole("button", { name: "取消" }).click();
  await expect(page.getByText("没有确认身份，所以没有改动。")).toBeVisible();

  await submit(page, "发送验证码");
  const password = dialog(page).getByLabel("密码", { exact: true });
  await password.fill("wrong-password");
  await dialog(page).getByRole("button", { name: "继续" }).click();
  await expect(dialog(page).getByText("邮箱或密码不对。")).toBeVisible();
  await expectSound(page);
  await password.fill(account.password);
  await dialog(page).getByRole("button", { name: "继续" }).click();
  await expect(dialog(page)).toBeHidden();

  await fillCode(page, await waitForCode(next), "确认修改");
  await expect(page.getByText(`邮箱已改成 ${next}。`)).toBeVisible();
  await expect(page.getByText(`现在用的是 ${next}。`)).toBeVisible();
  // 原邮箱收到通知，被别人改了也能发现。通知里不写新邮箱。
  const notice = await waitForMail(account.email, 2);
  expect(notice.subject).toBe("你的 Whimview 邮箱已更改");
  expect(notice.text).not.toContain(next);

  await signOut(page);
  await signIn(page, next, account.password);
  await expectSignedIn(page, account);
});

test("新邮箱和现在的一样时直接说明", async ({ page }) => {
  const account = newAccount();
  await signUp(page, account);
  await page.goto("/account/security");
  await page.getByLabel("新邮箱").fill(account.email.toUpperCase());
  await submit(page, "发送验证码");
  await expect(page.getByText("这就是现在用的邮箱。")).toBeVisible();
});

test("没有密码的人：用验证码确认身份后设置密码，才能解绑唯一的第三方账号", async ({ page }) => {
  const account = newAccount();
  await signUpWithoutPassword(page, account);
  await linkGithub(account.email);
  await ageSessions(account.email);
  await page.goto("/account/security");
  const unlink = main(page).getByRole("button", { name: "解绑 GitHub" });
  await expect(unlink).toBeDisabled();
  await expect(page.getByText("先设置密码才能解绑")).toBeVisible();

  await page.getByLabel("新密码").fill(account.password);
  await submit(page, "设置密码");
  await dialog(page).getByRole("button", { name: "发送验证码" }).click();
  await dialog(page)
    .getByLabel("邮件里的验证码")
    .fill(await waitForCode(account.email, 2));
  await dialog(page).getByRole("button", { name: "继续" }).click();
  await expect(page.getByText("密码已设置。")).toBeVisible();
  await expect(page.getByLabel("当前密码")).toBeVisible();

  await unlink.click();
  await expect(page.getByText("已解绑 GitHub。")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "绑定 GitHub" })).toBeEnabled();

  await signOut(page);
  await signIn(page, account.email, account.password);
  await expectSignedIn(page, account);
});

test("绑定第三方账号没成功，退回来时说明原因", async ({ page }) => {
  await signUp(page, newAccount());
  await page.goto("/account/security?error=access_denied");
  await expect(main(page).getByRole("alert")).toHaveText("你取消了授权，没有绑定。");
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test("账号设置的排版和无障碍", async ({ page }) => {
      await signUp(page, newAccount());
      for (const path of ["/account", "/account/security"]) {
        await page.goto(path);
        await expect(page.locator("button[type=submit]").first()).toBeEnabled();
        await expectSound(page);
        await page.screenshot({
          path: test.info().outputPath(`${path.slice(1).replace("/", "-")}.png`),
          fullPage: true,
        });
      }
    });
  });
}
