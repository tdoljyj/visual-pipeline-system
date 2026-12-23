"use server";

import { cookies } from "next/headers";
import { isLocale, isTheme, LOCALE_COOKIE, THEME_COOKIE } from "../preferences.ts";

const cookie = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
} as const;

// 参数来自浏览器，类型只是约定，存之前都要再查一遍。

export async function saveLocale(locale: string): Promise<void> {
  if (isLocale(locale)) (await cookies()).set(LOCALE_COOKIE, locale, cookie);
}

export async function saveTheme(theme: string): Promise<void> {
  if (isTheme(theme)) (await cookies()).set(THEME_COOKIE, theme, cookie);
}
