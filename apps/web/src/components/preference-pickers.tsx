"use client";

import { Picker } from "@whimview/ui";
import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { saveLocale, saveTheme } from "../app/actions.ts";
import { LOCALES, THEMES, type Locale, type Theme } from "../preferences.ts";
import { useHydrated } from "./auth/auth-form.ts";

// 语言名用它自己的文字写，看不懂当前界面的人也能找到。
const LOCALE_NAMES: Record<Locale, string> = { "zh-CN": "简体中文", en: "English" };

export function PreferencePickers({ theme }: { theme: Theme }) {
  const t = useTranslations("preferences");
  const hydrated = useHydrated();
  const [, startTransition] = useTransition();
  const [shownTheme, showTheme] = useOptimistic(theme);
  const [shownLocale, showLocale] = useOptimistic(useLocale());

  return (
    <>
      <Picker
        label={t("theme")}
        value={shownTheme}
        options={THEMES.map((value) => ({ value, label: t(`themes.${value}`) }))}
        align="end"
        disabled={!hydrated}
        onChange={(next) =>
          startTransition(async () => {
            showTheme(next);
            await saveTheme(next);
          })
        }
      />
      <Picker
        label={t("language")}
        value={shownLocale}
        options={LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))}
        align="end"
        disabled={!hydrated}
        onChange={(next) =>
          startTransition(async () => {
            showLocale(next);
            await saveLocale(next);
          })
        }
      />
    </>
  );
}
