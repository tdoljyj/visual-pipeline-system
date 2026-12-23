import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** 页面不能横向滚动，也不能有无障碍问题。 */
async function expectSound(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, at: nodes.map((n) => n.target) }))).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test("首页能进组件页", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1, name: "Whimview" })).toBeVisible();
      await expectSound(page);
      await page.getByRole("link", { name: "看界面组件" }).click();
      await expect(page).toHaveURL("/ui");
      await expect(page.getByRole("heading", { level: 1, name: "界面组件" })).toBeVisible();
    });

    test("组件页", async ({ page }) => {
      await page.goto("/ui");
      await expectSound(page);
    });

    test("不存在的页面", async ({ page }) => {
      const response = await page.goto("/nope");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "没有这个页面" })).toBeAttached();
      await expectSound(page);
      await page.getByRole("link", { name: "回首页" }).click();
      await expect(page).toHaveURL("/");
    });
  });
}

test("健康检查", async ({ request }) => {
  for (const path of ["/api/healthz", "/api/readyz"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  }
});
