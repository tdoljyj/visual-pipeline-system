import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** 页面不能横向滚动，也不能有无障碍问题。 */
export async function expectSound(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // 等过渡动画走完，否则量到的是半途的颜色。“处理中”这类循环动画没有终点，不等。
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, at: nodes.map((n) => n.target) }))).toEqual([]);
}
