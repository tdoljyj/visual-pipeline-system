"use client";

import { Button, TextLink } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authRequest, checkEmail } from "../../auth-request.ts";
import type { SocialProvider } from "../../server/auth.ts";
import { text, useAuthForm, useHydrated } from "./auth-form.ts";
import { CodeStep, enter, sendCode, type CodePurpose } from "./code-step.tsx";
import {
  AuthForm,
  AuthLink,
  AuthPanel,
  EmailField,
  FormError,
  PasswordField,
  SubmitButton,
} from "./parts.tsx";
import { SocialButtons } from "./social-buttons.tsx";

/** 从第三方登录退回来的原因。 */
export type SocialError = "not_linked" | "cancelled" | "failed";

export function SignInForm({
  providers,
  socialError,
}: {
  providers: SocialProvider[];
  socialError?: SocialError | undefined;
}) {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<"password" | "code">("password");
  const [purpose, setPurpose] = useState<CodePurpose | null>(null);
  const hydrated = useHydrated();

  if (purpose) {
    return <CodeStep email={email.trim()} purpose={purpose} onBack={() => setPurpose(null)} />;
  }
  const Form = method === "password" ? PasswordForm : EmailCodeForm;
  return (
    <AuthPanel
      title={t("signIn.title")}
      intro={
        <>
          {t("signIn.noAccount")}{" "}
          <TextLink asChild tone="accent">
            <AuthLink href="/sign-up">{t("signIn.toSignUp")}</AuthLink>
          </TextLink>
        </>
      }
    >
      <FormError>{socialError && t(`socialErrors.${socialError}`)}</FormError>
      <Form email={email} onEmail={setEmail} onCode={setPurpose} />
      <Button
        variant="ghost"
        disabled={!hydrated}
        onClick={() => setMethod(method === "password" ? "code" : "password")}
      >
        {t(method === "password" ? "signIn.useCode" : "signIn.usePassword")}
      </Button>
      <SocialButtons providers={providers} />
    </AuthPanel>
  );
}

interface StepProps {
  email: string;
  onEmail: (email: string) => void;
  onCode: (purpose: CodePurpose) => void;
}

function PasswordForm({ email, onEmail, onCode }: StepProps) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const submit = async (data: FormData) => {
    const address = email.trim();
    const password = text(data, "password");
    const invalid = checkEmail(address) ?? (password ? null : "password_required");
    if (invalid) return invalid;
    const result = await authRequest("/sign-in/email", { email: address, password });
    if (result.ok) return enter(result.data);
    if (result.error !== "unverified") return result.error;
    // 密码对、邮箱还没验证：补发验证码，接着走激活。
    const sent = await sendCode("activate", address);
    if (!sent.ok) return sent.error;
    onCode({ kind: "activate", password });
    return null;
  };
  return (
    <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
      <FormError>{form.formError}</FormError>
      <EmailField value={email} onChange={onEmail} error={form.errorOf("email")} />
      <PasswordField kind="current" error={form.errorOf("password")} />
      <SubmitButton busy={form.busy}>{t("signIn.submit")}</SubmitButton>
      <TextLink asChild>
        <AuthLink href="/forgot-password" className="self-start">
          {t("signIn.forgot")}
        </AuthLink>
      </TextLink>
    </AuthForm>
  );
}

function EmailCodeForm({ email, onEmail, onCode }: StepProps) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const submit = async () => {
    const invalid = checkEmail(email.trim());
    if (invalid) return invalid;
    const sent = await sendCode("sign-in", email.trim());
    if (!sent.ok) return sent.error;
    onCode({ kind: "sign-in" });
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
