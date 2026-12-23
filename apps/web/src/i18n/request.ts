import { getRequestConfig } from "next-intl/server";
import en from "../../messages/en.json" with { type: "json" };
import zhCN from "../../messages/zh-CN.json" with { type: "json" };
import { readLocale } from "../server/preferences.ts";

const messages = { en, "zh-CN": zhCN };

export default getRequestConfig(async () => {
  const locale = await readLocale();
  return { locale, messages: messages[locale], timeZone: "UTC" };
});
