import type { RequestConfig } from "next-intl/server";
import en from "../../messages/en.json" with { type: "json" };
import zhCN from "../../messages/zh-CN.json" with { type: "json" };
import { readLocale } from "../server/preferences.ts";

const messages = { en, "zh-CN": zhCN };

/** 只引类型，不用 getRequestConfig：next-intl/server 会反过来加载本文件，互相引用在开发模式下会出错。 */
export default async function requestConfig(): Promise<RequestConfig> {
  const locale = await readLocale();
  return { locale, messages: messages[locale], timeZone: "UTC" };
}
