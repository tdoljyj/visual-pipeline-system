"use client";

import { Button, Chip, IconButton, Picker, Sheet, Switch } from "@whimview/ui";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

export function BusyButton() {
  const t = useTranslations("gallery.buttons");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), 2000);
    return () => clearTimeout(timer);
  }, [busy]);
  return (
    <Button variant="secondary" busy={busy} onClick={() => setBusy(true)}>
      {busy ? t("busy") : t("start")}
    </Button>
  );
}

export function IconDemo() {
  const t = useTranslations("gallery.buttons");
  const [starred, setStarred] = useState(false);
  return (
    <IconButton label={t("star")} aria-pressed={starred} onClick={() => setStarred(!starred)}>
      <Star size={20} strokeWidth={1.5} fill={starred ? "currentColor" : "none"} aria-hidden />
    </IconButton>
  );
}

export function PickerDemo() {
  const t = useTranslations("gallery.choices");
  const [value, setValue] = useState<"one" | "three" | "five">("three");
  return (
    <Picker
      label={t("directions")}
      value={value}
      onChange={setValue}
      options={(["one", "three", "five"] as const).map((key) => ({
        value: key,
        label: t(`counts.${key}`),
        description: t(`countNotes.${key}`),
      }))}
    />
  );
}

export function ChipDemo() {
  const t = useTranslations("gallery.choices");
  const [value, setValue] = useState<"all" | "web" | "mobile">("all");
  return (["all", "web", "mobile"] as const).map((key) => (
    <Chip key={key} selected={value === key} onClick={() => setValue(key)}>
      {t(`filters.${key}`)}
    </Chip>
  ));
}

export function SwitchDemo() {
  const t = useTranslations("gallery.choices");
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <Switch id={id} defaultChecked />
      <label htmlFor={id}>{t("autosave")}</label>
    </div>
  );
}

export function SheetDemo() {
  const t = useTranslations("gallery.overlays");
  return (
    <Sheet
      trigger={<Button variant="ghost">{t("openSheet")}</Button>}
      title={t("sheetTitle")}
      description={t("sheetDescription")}
      closeLabel={t("close")}
    >
      <p>{t("sheetBody")}</p>
    </Sheet>
  );
}
