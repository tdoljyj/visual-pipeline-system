import { cookies, headers } from "next/headers";
import {
  isLocale,
  isTheme,
  LOCALE_COOKIE,
  negotiateLocale,
  THEME_COOKIE,
  type Locale,
  type Theme,
} from "../preferences.ts";

export async function readLocale(): Promise<Locale> {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : negotiateLocale((await headers()).get("accept-language"));
}

export async function readTheme(): Promise<Theme> {
  const saved = (await cookies()).get(THEME_COOKIE)?.value;
  return isTheme(saved) ? saved : "system";
}
