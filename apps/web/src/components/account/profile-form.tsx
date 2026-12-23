"use client";

import { Field, Input } from "@whimview/ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authRequest, type AuthErrorCode } from "../../auth-request.ts";
import { text, useAuthForm } from "../auth/auth-form.ts";
import { AuthForm, FormError, SubmitButton } from "../auth/parts.tsx";
import { Done } from "./section.tsx";

/** 和后端的上限一致，超出的部分后端会截掉。 */
const PROFILE_MAX = 80;

export function ProfileForm({ name, occupation }: { name: string; occupation: string }) {
  const t = useTranslations("settings");
  const router = useRouter();
  const form = useAuthForm();
  const [saved, setSaved] = useState(false);

  const submit = async (data: FormData): Promise<AuthErrorCode | null> => {
    setSaved(false);
    const newName = text(data, "name").trim();
    if (!newName) return "name_required";
    const result = await authRequest("/update-user", {
      name: newName,
      occupation: data.get("occupation"),
    });
    if (!result.ok) return result.error;
    setSaved(true);
    form.idle();
    router.refresh();
    return null;
  };

  return (
    <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
      <FormError>{form.formError}</FormError>
      <Field label={t("profile.name")} error={form.errorOf("name")}>
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="nickname"
            maxLength={PROFILE_MAX}
            defaultValue={name}
            required
          />
        )}
      </Field>
      <Field label={t("profile.occupation")} hint={t("profile.occupationHint")}>
        {(control) => (
          <Input
            {...control}
            name="occupation"
            autoComplete="organization-title"
            maxLength={PROFILE_MAX}
            defaultValue={occupation}
          />
        )}
      </Field>
      <Done>{saved && t("profile.saved")}</Done>
      <SubmitButton busy={form.busy}>{t("profile.submit")}</SubmitButton>
    </AuthForm>
  );
}
