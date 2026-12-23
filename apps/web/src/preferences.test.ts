import { expect, test } from "vitest";
import en from "../messages/en.json" with { type: "json" };
import zhCN from "../messages/zh-CN.json" with { type: "json" };
import { localeFromHeaders, negotiateLocale } from "./preferences.ts";

test.each([
  ["zh-CN,zh;q=0.9,en;q=0.8", "zh-CN"],
  ["zh-TW", "zh-CN"],
  ["en-GB,en;q=0.9", "en"],
  ["en;q=0.5, zh;q=0.9", "zh-CN"],
  ["fr-FR,zh;q=0.3", "zh-CN"],
  ["zh;q=0,en;q=0.1", "en"],
  ["fr", "en"],
  ["*", "en"],
  ["", "en"],
  [null, "en"],
])("Accept-Language 为 %j 时用 %s", (header, expected) => {
  expect(negotiateLocale(header)).toBe(expected);
});

/** 每条文案的位置，加上里面的占位符。 */
function shape(value: unknown, path = ""): string[] {
  if (typeof value === "string") {
    return [`${path} ${(value.match(/\{\w+/g) ?? []).sort().join(",")}`];
  }
  return Object.entries(value as object).flatMap(([k, v]) => shape(v, `${path}.${k}`));
}

test("两种语言的文案条目和占位符一致", () => {
  expect(shape(en).sort()).toEqual(shape(zhCN).sort());
});

test("请求的语言先看用户选过的，再看浏览器", () => {
  const locale = (cookie: string) =>
    localeFromHeaders(new Headers({ cookie, "accept-language": "zh-CN" }));
  expect(locale("a=1; wv_locale=en")).toBe("en");
  expect(locale("wv_locale=xx")).toBe("zh-CN");
  expect(locale("")).toBe("zh-CN");
});
