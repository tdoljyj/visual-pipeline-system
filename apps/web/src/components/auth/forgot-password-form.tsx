"use client";

import { TextLink } from "@whimview/ui";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { checkEmail } from "../../auth-request.ts";
import { useAuthForm } from "./auth-form.ts";
import { CodeStep, sendCode } from "./code-step.tsx";
import { AuthForm, AuthPanel, EmailField, FormError, SubmitButton } from "./parts.tsx";

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <CodeStep email={email.trim()} purpose={{ kind: "reset" }} onBack={() => setSent(false)} />
    );
  }
  return (
    <AuthPanel title={t("forgot.title")} intro={t("forgot.intro")}>
      <EmailForm email={email} onEmail={setEmail} onSent={() => setSent(true)} />
      <TextLink asChild>
        <Link href="/sign-in" className="self-start">
          {t("forgot.back")}
        </Link>
      </TextLink>
    </AuthPanel>
  );
}

function EmailForm({
  email,
  onEmail,
  onSent,
}: {
  email: string;
  onEmail: (email: string) => void;
  onSent: () => void;
}) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const submit = async () => {
    const invalid = checkEmail(email.trim());
    if (invalid) return invalid;
    const result = await sendCode("reset", email.trim());
    if (!result.ok) return result.error;
    onSent();
    return null;
  };
  return (
    <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
      <FormError>{form.formError}</FormError>
      <EmailField value={email} onChange={onEmail} error={form.errorOf("email")} />
      <SubmitButton busy={form.busy}>{t("sendCode")}</SubmitButton>
    </AuthForm>
  );
}
