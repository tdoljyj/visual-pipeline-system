"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authRequest, checkNewPassword, type AuthErrorCode } from "../../auth-request.ts";
import { text, useAuthForm } from "../auth/auth-form.ts";
import { AuthForm, FormError, PasswordField, SubmitButton } from "../auth/parts.tsx";
import { Done, Section } from "./section.tsx";
import { useVerified } from "./verify.tsx";

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const t = useTranslations("settings.password");
  const router = useRouter();
  const form = useAuthForm();
  const verified = useVerified();
  const [done, setDone] = useState<"changed" | "added">();

  const submit = async (
    data: FormData,
    element: HTMLFormElement,
  ): Promise<AuthErrorCode | null> => {
    setDone(undefined);
    const currentPassword = text(data, "current");
    if (hasPassword && !currentPassword) return "current_required";
    const newPassword = text(data, "password");
    const invalid = checkNewPassword(newPassword);
    if (invalid) return invalid;
    const result = hasPassword
      ? await authRequest("/change-password", {
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        })
      : await verified(() => authRequest("/set-password", { newPassword }));
    if (!result.ok) return result.error;
    element.reset();
    setDone(hasPassword ? "changed" : "added");
    form.idle();
    router.refresh();
    return null;
  };

  return (
    <Section title={t("title")} intro={t(hasPassword ? "changeIntro" : "setIntro")}>
      <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
        <FormError>{form.formError}</FormError>
        {hasPassword && (
          <PasswordField
            kind="current"
            name="current"
            label={t("current")}
            error={form.errorOf("current")}
          />
        )}
        <PasswordField kind="new" label={t("new")} error={form.errorOf("password")} />
        <Done>{done && t(done)}</Done>
        <SubmitButton variant="secondary" busy={form.busy}>
          {t(hasPassword ? "change" : "set")}
        </SubmitButton>
      </AuthForm>
    </Section>
  );
}
