"use client";

import { Button, Field, Input, Sheet } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useRef, useState, type SubmitEvent } from "react";
import type { RequestError } from "./request.ts";

/** 和后端的上限一致。 */
export const NAME_MAX = 120;

/** 新建、改名共用：只填一个名称。onSubmit 返回错误就显示，返回 null 表示成功。 */
export function NameSheet({
  title,
  submitLabel,
  initial = "",
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial?: string;
  onSubmit: (name: string) => Promise<RequestError | null>;
  onClose: () => void;
}) {
  const t = useTranslations("files");
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const name = input.current?.value.trim() ?? "";
    if (!name) {
      setError(t("nameRequired"));
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const code = await onSubmit(name);
    if (!code) return;
    setBusy(false);
    setError(t(`errors.${code}`));
    input.current?.focus();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={title} closeLabel={t("close")}>
      <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        <Field label={t("name")} error={error}>
          {(control) => (
            <Input {...control} ref={input} maxLength={NAME_MAX} defaultValue={initial} required />
          )}
        </Field>
        <Button type="submit" busy={busy}>
          {submitLabel}
        </Button>
      </form>
    </Sheet>
  );
}
