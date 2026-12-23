"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Version } from "../state/request.ts";

/** 一个版本怎么称呼：有名字用名字，没有就用时间。时间按用户电脑的时区。 */
export function useVersionLabel() {
  const t = useTranslations("editor.history");
  const format = useFormatter();
  return (version: Version): { title: string; detail: string } => {
    const time = format.dateTime(new Date(version.savedAt), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    const person = version.savedBy;
    const by = version.agent ? (person ? t("agent", { name: person }) : t("someAgent")) : person;
    return {
      title: version.name ?? time,
      detail: [version.name === null ? null : time, by].filter(Boolean).join(" · "),
    };
  };
}
