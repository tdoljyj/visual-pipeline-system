import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { renderThemeCss, renderTokensCss } from "./css.ts";
import { tokens, type ColorToken } from "./index.ts";

const generated = (name: string) =>
  readFile(new URL(`./generated/${name}`, import.meta.url), "utf8");

test("生成的 CSS 与 tokens.json 同步（不同步就运行 pnpm tokens:build）", async () => {
  expect(await generated("tokens.css")).toBe(renderTokensCss(tokens));
  expect(await generated("theme.css")).toBe(renderThemeCss(tokens));
});

test("明暗两套颜色的名字一一对应", () => {
  expect(Object.keys(tokens.color.dark)).toEqual(Object.keys(tokens.color.light));
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT_PAIRS: [text: ColorToken, background: ColorToken][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "surface-2"],
  ["text-2", "bg"],
  ["text-2", "surface"],
  ["text-3", "bg"],
  ["text-3", "surface"],
  ["light-text", "bg"],
  ["on-light", "btn-primary"],
  ["on-light", "btn-primary-hover"],
  ["on-light", "btn-primary-press"],
  ["succ", "bg"],
  ["warn", "bg"],
  ["err", "bg"],
];

test.each(["light", "dark"] as const)("%s：文字与底色的对比度不低于 4.5", (theme) => {
  const colors = tokens.color[theme];
  const low = TEXT_PAIRS.map(([t, b]) => ({
    pair: `${t} / ${b}`,
    ratio: contrast(colors[t], colors[b]),
  }));
  expect(low.filter((p) => p.ratio < 4.5)).toEqual([]);
});
