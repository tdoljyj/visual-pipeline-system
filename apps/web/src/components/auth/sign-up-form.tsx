"use client";

import { TextLink } from "@whimview/ui";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { authRequest, checkEmail, checkNewPassword } from "../../auth-request.ts";
import type { SocialProvider } from "../../server/auth.ts";
import { text, useAuthForm } from "./auth-form.ts";
import { CodeStep } from "./code-step.tsx";
import {
  AuthForm,
  AuthPanel,
  EmailField,
  FormError,
  PasswordField,
  SubmitButton,
} from "./parts.tsx";
import { SocialButtons } from "./social-buttons.tsx";

export function SignUpForm({ providers }: { providers: SocialProvider[] }) {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState<string | null>(null);

  if (password !== null) {
    return (
      <CodeStep
        email={email.trim()}
        purpose={{ kind: "activate", password }}
        onBack={() => setPassword(null)}
      />
    );
  }
  return (
    <AuthPanel
      title={t("signUp.title")}
      intro={
        <>
          {t("signUp.hasAccount")}{" "}
          <TextLink asChild tone="accent">
            <Link href="/sign-in">{t("signUp.toSignIn")}</Link>
          </TextLink>
        </>
      }
    >
      <DetailsForm email={email} onEmail={setEmail} onDone={setPassword} />
      <SocialButtons providers={providers} />
    </AuthPanel>
  );
}

function DetailsForm({
  email,
  onEmail,
  onDone,
}: {
  email: string;
  onEmail: (email: string) => void;
  onDone: (password: string) => void;
}) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const submit = async (data: FormData) => {
    const address = email.trim();
    const password = text(data, "password");
    const invalid = checkEmail(address) ?? checkNewPassword(password);
    if (invalid) return invalid;
    // 名字留空，服务端先用邮箱 @ 前面的部分。验证码由服务端随后发出。
    const result = await authRequest("/sign-up/email", { name: "", email: address, password });
    if (!result.ok) return result.error;
    onDone(password);
    return null;
  };
  return (
    <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
      <FormError>{form.formError}</FormError>
      <EmailField value={email} onChange={onEmail} error={form.errorOf("email")} />
      <PasswordField kind="new" error={form.errorOf("password")} />
      <SubmitButton busy={form.busy}>{t("signUp.submit")}</SubmitButton>
    </AuthForm>
  );
}
