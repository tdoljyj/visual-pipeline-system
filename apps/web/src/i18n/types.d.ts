import type messages from "../../messages/zh-CN.json";
import type { Locale as AppLocale } from "../preferences.ts";

declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof messages;
  }
}
