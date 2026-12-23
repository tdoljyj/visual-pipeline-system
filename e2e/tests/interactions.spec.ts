import { expect, test, type Page } from "@playwright/test";

async function choose(page: Page, picker: RegExp, option: string) {
  await page.getByRole("button", { name: picker }).click();
  await page.getByRole("menuitemradio", { name: option }).click();
}

/** 页面接管前按键没有反应；页头的切换按钮接管后才可用，等它就行。 */
async function openReady(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: /^语言/ })).toBeEnabled();
}

test("主题切换后刷新仍保留", async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/");
  const light = await background();

  await choose(page, /^主题/, "深色");
  await expect.poll(background).not.toBe(light);
  await expect(page.getByRole("button", { name: /^主题/ })).toContainText("深色");
  const dark = await background();

  await page.reload();
  expect(await background()).toBe(dark);
});

test("语言切换后刷新仍保留", async ({ page }) => {
  await page.goto("/ui");
  await choose(page, /^语言/, "English");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("界面组件");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test.describe("英文浏览器", () => {
  test.use({ locale: "en-US" });
  test("第一次打开就是英文", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test("抽屉可以只用键盘操作", async ({ page }) => {
  await openReady(page, "/ui");
  const trigger = page.getByRole("button", { name: "打开抽屉" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "方向详情" });
  await expect(sheet).toBeVisible();

  // 焦点一直留在抽屉里。
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(sheet.locator(":focus")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("下拉可以只用键盘选择", async ({ page }) => {
  await openReady(page, "/ui");
  const picker = page.getByRole("button", { name: /^方向数/ });
  await expect(picker).toContainText("3 个");
  await picker.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitemradio").last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toContainText("5 个");
  await expect(picker).toBeFocused();
});
