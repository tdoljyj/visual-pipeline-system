import { expect, type Page } from "@playwright/test";
import { newAccount, signUp, test, WORKSPACE_URL } from "../account.ts";
import { expectSound } from "../sound.ts";

const status = (page: Page, text: string) =>
  page.getByRole("banner").getByRole("status").filter({ hasText: text });
const canvas = (page: Page) => page.getByLabel("画布", { exact: true });
const tool = (page: Page, name: string) =>
  page.getByRole("group", { name: "工具" }).getByRole("button", { name, exact: true });
const view = (page: Page, name: string) =>
  page.getByRole("group", { name: "撤销和缩放" }).getByRole("button", { name });
const layers = (page: Page) => page.getByRole("complementary", { name: "图层" });
const properties = (page: Page) => page.getByRole("complementary", { name: "属性" });
const layer = (page: Page, name: string) => layers(page).getByRole("button", { name, exact: true });

async function openFile(page: Page) {
  await signUp(page, newAccount());
  await page.getByRole("main").getByRole("button", { name: "新建文件" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("名称").fill("登录页");
  await sheet.getByRole("button", { name: "新建", exact: true }).click();
  await expect(canvas(page)).toBeVisible();
}

type Panel = "图层" | "属性" | "版本历史";

/** 窄屏上面板默认收着，打开后盖住画布下半边。 */
async function toggle(page: Page, name: Panel, open: boolean) {
  await expect(canvas(page)).toBeVisible();
  const button = page.getByRole("banner").getByRole("button", { name, exact: true });
  if ((await button.isVisible()) && (await button.getAttribute("aria-pressed")) !== String(open))
    await button.click();
}
const show = (page: Page, name: Panel) => toggle(page, name, true);
const hide = (page: Page, name: Panel) => toggle(page, name, false);

/** 相对画布中心的屏幕位置。 */
async function at(page: Page, dx: number, dy: number) {
  const box = (await canvas(page).boundingBox())!;
  return { x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy };
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
}

test("画布：新建、移动、撤销重做、自动保存后重新打开还在", async ({ page }) => {
  await openFile(page);
  await tool(page, "容器").click();
  await drag(page, [-60, -40], [20, 20]);
  await show(page, "图层");
  await expect(layer(page, "容器")).toHaveAttribute("aria-pressed", "true");

  await show(page, "属性");
  const x = properties(page).getByLabel("X", { exact: true });
  const before = Number(await x.inputValue());
  await drag(page, [-20, -30], [10, -30]);
  await expect.poll(async () => Number(await x.inputValue())).toBeGreaterThan(before);
  const after = await x.inputValue();

  await hide(page, "属性");
  await view(page, "撤销").click();
  await show(page, "属性");
  await expect(x).toHaveValue(String(before));
  await hide(page, "属性");
  await view(page, "重做").click();
  await show(page, "属性");
  await expect(x).toHaveValue(after);

  await properties(page).getByLabel("名称").fill("卡片");
  await properties(page).getByLabel("宽", { exact: true }).fill("300");
  await expect(status(page, "已保存")).toBeVisible();

  await page.reload();
  await show(page, "图层");
  await layer(page, "卡片").click();
  await show(page, "属性");
  await expect(properties(page).getByLabel("宽", { exact: true })).toHaveValue("300");
  await expect(x).toHaveValue(after);
});

test("画布：双击改字、键盘操作、隐藏和锁定", async ({ page }) => {
  await openFile(page);
  // 键盘触发时直接放到画板正中。
  await tool(page, "文字").focus();
  await page.keyboard.press("Enter");
  await show(page, "图层");
  await expect(layer(page, "文字")).toBeVisible();
  await hide(page, "图层");
  const text = canvas(page).getByText("文字", { exact: true });
  await text.dblclick({ force: true });
  await page.keyboard.type("欢迎回来");
  await page.keyboard.press("Escape");
  await expect(canvas(page).getByText("欢迎回来")).toBeVisible();

  await show(page, "图层");
  await layers(page).getByRole("button", { name: "隐藏“文字”" }).click();
  await expect(canvas(page).getByText("欢迎回来")).toBeHidden();
  await layers(page).getByRole("button", { name: "显示“文字”" }).click();
  await layers(page).getByRole("button", { name: "锁定“文字”" }).click();
  await layer(page, "文字").click();
  await page.keyboard.press("Delete");
  await expect(layer(page, "文字")).toBeVisible();
  await layers(page).getByRole("button", { name: "解锁“文字”" }).click();
  await layer(page, "文字").click();
  await page.keyboard.press("Delete");
  await expect(layer(page, "文字")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(layer(page, "文字")).toBeVisible();
});

test("画布：缩放和适应画布", async ({ page }) => {
  await openFile(page);
  const percent = view(page, "缩放到 100%");
  // 打开后会先缩到看得见整个画板。
  await expect(percent).not.toHaveText("100%");
  const fitted = await percent.innerText();
  await percent.click();
  await expect(percent).toHaveText("100%");
  await view(page, "放大").click();
  await expect(percent).toHaveText("125%");
  await view(page, "看到全部画板").click();
  await expect(percent).toHaveText(fitted);
});

test("编辑器：各个面板符合无障碍要求，不横向溢出", async ({ page }) => {
  await openFile(page);
  await expectSound(page);
  await tool(page, "按钮").focus();
  await page.keyboard.press("Enter");
  await show(page, "图层");
  await expectSound(page);
  await show(page, "属性");
  await expectSound(page);
});

test("编辑器：存不上会说明，恢复后能重试；离开前先存好", async ({ page }) => {
  await openFile(page);
  await page.route("**/design", (route) =>
    route.request().method() === "PUT" ? route.abort() : route.continue(),
  );
  await tool(page, "图标").focus();
  await page.keyboard.press("Enter");
  const alert = page.getByRole("alert").filter({ hasText: "没存上，会自动重试" });
  await expect(alert).toBeVisible();
  await page.unroute("**/design");
  await alert.getByRole("button", { name: "重试" }).click();
  await expect(status(page, "已保存")).toBeVisible();

  await tool(page, "图片").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "回到文件" }).click();
  await expect(page).toHaveURL(WORKSPACE_URL);
  await page.getByRole("main").getByRole("link", { name: "登录页", exact: true }).click();
  await show(page, "图层");
  await expect(layer(page, "图片")).toBeVisible();
  await expect(layer(page, "图标")).toBeVisible();
});

test("编辑器：别处改过时不会悄悄覆盖", async ({ page, context }) => {
  await openFile(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(canvas(other)).toBeVisible();
  await tool(other, "图标").focus();
  await other.keyboard.press("Enter");
  await expect(status(other, "已保存")).toBeVisible();
  await other.close();

  await tool(page, "图片").focus();
  await page.keyboard.press("Enter");
  const alert = page.getByRole("alert").filter({ hasText: "这个文件在别处改过了" });
  await expect(alert).toBeVisible();
  page.on("dialog", (dialog) => void dialog.accept());
  await alert.getByRole("button", { name: "重新加载" }).click();
  await show(page, "图层");
  await expect(layer(page, "图标")).toBeVisible();
  await expect(layer(page, "图片")).toHaveCount(0);
});

test("画布：框选、参考线、对齐和自动布局", async ({ page }) => {
  await openFile(page);
  const boxes: [[number, number], [number, number]][] = [
    [
      [-90, -60],
      [-50, -30],
    ],
    [
      [10, -20],
      [50, 10],
    ],
  ];
  for (const [from, to] of boxes) {
    await tool(page, "容器").click();
    await drag(page, from, to);
  }

  const start = await at(page, -110, -80);
  const end = await at(page, 70, 30);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 3 });
  await expect(page.locator("[data-marquee]")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-marquee]")).toHaveCount(0);
  await expect(page.locator("[data-selected]")).toHaveCount(2);
  await show(page, "属性");
  await expect(properties(page).getByText("已选中 2 个")).toBeVisible();
  await properties(page).getByRole("button", { name: "顶部对齐" }).click();
  await hide(page, "属性");

  // 上下错开几个像素，应当吸回同一条线上。
  const empty = await at(page, 0, 60);
  await page.mouse.click(empty.x, empty.y);
  const grab = await at(page, 30, -45);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 9, grab.y + 3, { steps: 3 });
  await expect(page.locator("[data-guide=y]").first()).toBeAttached();
  await page.mouse.up();
  await expect(page.locator("[data-guide]")).toHaveCount(0);

  await show(page, "属性");
  await properties(page).getByLabel("方向").selectOption("row");
  await expect(properties(page).getByLabel("间距")).toHaveValue("8");
  await hide(page, "属性");
  await tool(page, "图标").click();
  const inside = await at(page, 45, -45);
  await page.mouse.click(inside.x, inside.y);
  await show(page, "属性");
  await expect(properties(page).getByText("位置由上一层的自动布局来排。")).toBeVisible();
  await expect(properties(page).getByLabel("X", { exact: true })).toHaveCount(0);
  await expectSound(page);
});

test("画布：包成自动布局、随内容、填满和画板自动布局", async ({ page }) => {
  await openFile(page);
  await tool(page, "容器").click();
  await drag(page, [-90, -60], [-50, -30]);
  await tool(page, "容器").click();
  await drag(page, [10, -60], [50, -30]);
  await drag(page, [-110, -80], [70, 0]);
  await expect(page.locator("[data-selected]")).toHaveCount(2);

  await show(page, "属性");
  const props = properties(page);
  await props.getByRole("button", { name: "包成自动布局" }).click();
  await expect(props.getByLabel("方向")).toHaveValue("row");
  await expect(props.getByLabel("横向大小")).toHaveValue("hug");
  const width = props.getByLabel("宽", { exact: true });
  const before = Number(await width.inputValue());
  const gap = props.getByLabel("间距");
  await gap.fill(String(Number(await gap.inputValue()) + 50));
  await gap.press("Enter");
  await expect(width).toHaveValue(String(before + 50));
  await width.fill("900");
  await width.press("Enter");
  await expect(props.getByLabel("横向大小")).toHaveValue("fixed");
  await hide(page, "属性");

  await show(page, "图层");
  await layer(page, "桌面").click();
  await hide(page, "图层");
  await show(page, "属性");
  await props.getByLabel("方向").selectOption("column");
  await props.getByLabel("纵向大小").selectOption("hug");
  await expect(props.getByLabel("高", { exact: true })).not.toHaveValue("900");
  await expectSound(page);
});

test("版本历史：起名、看以前的版本、退回", async ({ page }) => {
  await openFile(page);
  await tool(page, "图标").focus();
  await page.keyboard.press("Enter");
  await expect(status(page, "已保存")).toBeVisible();

  await show(page, "版本历史");
  const history = page.getByRole("complementary", { name: "版本历史" });
  await history.getByRole("button", { name: "给现在的内容起名" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("名称").fill("只有图标");
  await sheet.getByRole("button", { name: "保存", exact: true }).click();
  const version = history.getByRole("button", { name: /^只有图标/ });
  await expect(version).toBeVisible();
  await expectSound(page);
  await hide(page, "版本历史");

  await tool(page, "图片").focus();
  await page.keyboard.press("Enter");
  await show(page, "图层");
  await expect(layer(page, "图片")).toBeVisible();
  await expect(status(page, "已保存")).toBeVisible();

  // 看的时候画布换成那一版，工具收起来，内容改不动。
  await show(page, "版本历史");
  await version.click();
  const viewing = page.getByText("正在看以前的版本：只有图标");
  await expect(viewing).toBeVisible();
  await expect(tool(page, "图片")).toHaveCount(0);
  await expectSound(page);
  await page.getByRole("button", { name: "回到现在" }).click();
  await expect(viewing).toHaveCount(0);
  await show(page, "图层");
  await expect(layer(page, "图片")).toBeVisible();

  await show(page, "版本历史");
  await version.click();
  await page.getByRole("button", { name: "退回到这个版本" }).click();
  await expect(viewing).toHaveCount(0);
  await show(page, "图层");
  await expect(layer(page, "图标")).toBeVisible();
  await expect(layer(page, "图片")).toHaveCount(0);

  // 退回之前的样子也留着，能再退回去。
  await show(page, "版本历史");
  await expect(history.getByRole("listitem")).toHaveCount(3);
});
