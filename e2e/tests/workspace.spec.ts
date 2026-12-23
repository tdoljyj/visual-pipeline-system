import { expect, type Page } from "@playwright/test";
import { newAccount, signUp, test, WORKSPACE_URL } from "../account.ts";
import { expectSound } from "../sound.ts";

const main = (page: Page) => page.getByRole("main");
const fileLink = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
const tab = (page: Page, name: string) =>
  main(page).getByRole("navigation").getByRole("link", { name, exact: true });

async function fillName(page: Page, name: string, button: string) {
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("名称").fill(name);
  await sheet.getByRole("button", { name: button, exact: true }).click();
}

/** 建好会直接打开，再回到文件列表。 */
async function createFile(page: Page, name: string) {
  await main(page).getByRole("button", { name: "新建文件" }).click();
  await fillName(page, name, "新建");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.getByRole("link", { name: "回到文件" }).click();
  await expect(page).toHaveURL(WORKSPACE_URL);
  await expect(fileLink(page, name)).toBeVisible();
}

async function choose(page: Page, menu: string, item: string) {
  await main(page).getByRole("button", { name: menu, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

const expectDone = (page: Page, text: string) =>
  expect(main(page).getByRole("status").filter({ hasText: text })).toBeVisible();

test("文件：新建、改名、复制、收藏、搜索、最近打开", async ({ page }) => {
  await signUp(page, newAccount());
  await expect(main(page).getByText("还没有文件")).toBeVisible();
  await createFile(page, "登录页");
  await expect(main(page).getByText("刚刚更新")).toBeVisible();

  await choose(page, "“登录页”的更多操作", "改名");
  await fillName(page, "  ", "保存");
  await expect(page.getByRole("dialog").getByText("请填写名称")).toBeVisible();
  await fillName(page, "首页", "保存");
  await expectDone(page, "已改名");
  await expect(fileLink(page, "首页")).toBeVisible();

  await choose(page, "“首页”的更多操作", "复制");
  await expect(fileLink(page, "首页 副本")).toBeVisible();

  await main(page).getByRole("button", { name: "收藏“首页”", exact: true }).click();
  await expect(main(page).getByRole("button", { name: "取消收藏“首页”" })).toBeVisible();
  await tab(page, "收藏").click();
  await expect(page).toHaveURL(/view=favorites/);
  await expect(fileLink(page, "首页 副本")).toHaveCount(0);
  await expect(fileLink(page, "首页")).toBeVisible();

  // 副本没打开过，不在最近打开里。
  await tab(page, "最近打开").click();
  await expect(page).toHaveURL(/view=recent/);
  await expect(fileLink(page, "首页 副本")).toHaveCount(0);
  await expect(fileLink(page, "首页")).toBeVisible();

  await tab(page, "共享给我的").click();
  await expect(main(page).getByText("还没有共享给你的文件")).toBeVisible();

  await page.getByRole("searchbox").fill("副本");
  await page.getByRole("searchbox").press("Enter");
  await expect(main(page).getByRole("heading", { name: "“副本”的搜索结果" })).toBeVisible();
  await expect(fileLink(page, "首页 副本")).toBeVisible();
  await expect(fileLink(page, "首页")).toHaveCount(0);
});

test("回收站：删除后能恢复", async ({ page }) => {
  await signUp(page, newAccount());
  await createFile(page, "草稿");
  await choose(page, "“草稿”的更多操作", "移到回收站");
  await expectDone(page, "已移到回收站");
  await expect(fileLink(page, "草稿")).toHaveCount(0);

  await tab(page, "回收站").click();
  await expect(main(page).getByText("30 天后清除")).toBeVisible();
  await main(page).getByRole("button", { name: "恢复“草稿”" }).click();
  await expectDone(page, "已恢复");
  await expect(main(page).getByText("回收站是空的")).toBeVisible();

  await tab(page, "文件").click();
  await expect(fileLink(page, "草稿")).toBeVisible();
});

test("项目：新建、移入文件、改名、归档和取消归档", async ({ page }) => {
  await signUp(page, newAccount());
  await createFile(page, "海报");
  await tab(page, "项目").click();
  await main(page).getByRole("button", { name: "新建项目" }).click();
  await fillName(page, "春季活动", "新建");
  await expect(page.getByRole("heading", { level: 1, name: "春季活动" })).toBeVisible();
  await expect(main(page).getByText("项目里还没有文件")).toBeVisible();

  await tab(page, "文件").click();
  await choose(page, "“海报”的更多操作", "移动到项目");
  await page.getByRole("dialog").getByRole("button", { name: "春季活动" }).click();
  await expectDone(page, "已移动");

  await tab(page, "项目").click();
  await expect(main(page).getByText("1 个文件")).toBeVisible();
  await main(page).getByRole("link", { name: "春季活动" }).click();
  await expect(fileLink(page, "海报")).toBeVisible();

  await choose(page, "项目的更多操作", "改名");
  await fillName(page, "夏季活动", "保存");
  await expect(page.getByRole("heading", { level: 1, name: "夏季活动" })).toBeVisible();

  await choose(page, "项目的更多操作", "归档");
  await expect(main(page).getByRole("button", { name: "新建文件" })).toHaveCount(0);
  await choose(page, "项目的更多操作", "取消归档");
  await expect(main(page).getByRole("button", { name: "新建文件" })).toBeVisible();
});

test("别人的工作区和文件看不到，没登录要先登录", async ({ page, browser }) => {
  await signUp(page, newAccount());
  const workspace = page.url();
  await createFile(page, "私密");
  const file = await fileLink(page, "私密").getAttribute("href");

  const other = await browser.newContext({
    extraHTTPHeaders: { "cf-connecting-ip": "10.255.255.254" },
  });
  const stranger = await other.newPage();
  await stranger.goto(workspace);
  await expect(stranger).toHaveURL(/\/sign-in$/);
  await signUp(stranger, newAccount());
  for (const url of [workspace, new URL(file ?? "", workspace).href]) {
    await stranger.goto(url);
    await expect(stranger.getByRole("heading", { level: 1, name: "没有这个页面" })).toBeVisible();
  }
  await other.close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test("工作区各页的排版和无障碍", async ({ page }) => {
      const shot = async (name: string) => {
        await expectSound(page);
        await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
      };
      await signUp(page, newAccount());
      await shot("empty");
      await createFile(page, `很长的文件名${"长".repeat(80)}`);
      await createFile(page, "登录页");
      await shot("files");
      await main(page).getByRole("button", { name: "“登录页”的更多操作" }).click();
      await expect(page.getByRole("menuitem", { name: "改名" })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("menu.png") });
      await page.getByRole("menuitem", { name: "移动到项目" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await shot("move");
      await page.keyboard.press("Escape");
      await expect(main(page).getByRole("button", { name: "“登录页”的更多操作" })).toBeFocused();

      await tab(page, "项目").click();
      await main(page).getByRole("button", { name: "新建项目" }).click();
      await fillName(page, "春季活动", "新建");
      await expect(page.getByRole("heading", { level: 1, name: "春季活动" })).toBeVisible();
      await shot("project");
      await tab(page, "回收站").click();
      await expect(page.getByRole("heading", { level: 1, name: "回收站" })).toBeVisible();
      await shot("trash");
    });
  });
}
