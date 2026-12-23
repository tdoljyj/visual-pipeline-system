"use client";

import { Button, Field, Input } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  authRequest,
  checkNewPassword,
  type AuthErrorCode,
  type AuthResult,
} from "../../auth-request.ts";
import { text, useAuthForm } from "./auth-form.ts";
import { AuthForm, AuthPanel, FormError, PasswordField, SubmitButton } from "./parts.tsx";

/** sign-in 用验证码直接登录；activate 是注册后激活，密码前一步已填；reset 在这一步填新密码。 */
export type CodePurpose =
  { kind: "sign-in" } | { kind: "activate"; password: string } | { kind: "reset" };

export function sendCode(kind: CodePurpose["kind"], email: string): Promise<AuthResult> {
  return kind === "sign-in"
    ? authRequest("/email-otp/send-verification-otp", { email, type: "sign-in" })
    : authRequest("/email-otp/request-password-reset", { email });
}

/** 登录状态变了，整页重新打开，让服务端按新身份渲染。 */
export function enter(): null {
  window.location.assign("/");
  return null;
}

export function CodeStep({
  email,
  purpose,
  onBack,
}: {
  email: string;
  purpose: CodePurpose;
  onBack: () => void;
}) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const [resent, setResent] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  // 密码已经设好、只是接着登录时断了：再点一次只重试登录，验证码已经用掉了。
  const [savedPassword, setSavedPassword] = useState<string>();

  useEffect(() => codeRef.current?.focus(), []);

  const submit = async (data: FormData): Promise<AuthErrorCode | null> => {
    const otp = text(data, "code").replace(/\s/g, "");
    if (!otp) return "code_required";
    if (purpose.kind === "sign-in") {
      const result = await authRequest("/sign-in/email-otp", { email, otp });
      return result.ok ? enter() : result.error;
    }
    const password = purpose.kind === "reset" ? text(data, "password") : purpose.password;
    const invalid = checkNewPassword(password);
    if (invalid) return invalid;
    if (savedPassword !== password) {
      const reset = await authRequest("/email-otp/reset-password", { email, otp, password });
      if (!reset.ok) return reset.error;
      setSavedPassword(password);
    }
    const signIn = await authRequest("/sign-in/email", { email, password });
    return signIn.ok ? enter() : signIn.error;
  };

  const resend = async () => {
    const result = await sendCode(purpose.kind, email);
    if (!result.ok) return result.error;
    setResent(true);
    form.idle();
    codeRef.current?.focus();
    return null;
  };

  return (
    <AuthPanel title={t("code.title")} intro={t(`code.intro.${purpose.kind}`, { email })}>
      <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
        <FormError>{form.formError}</FormError>
        <Field
          label={t("code.label")}
          hint={<span role="status">{t(resent ? "code.resent" : "code.hint")}</span>}
          error={form.errorOf("code")}
        >
          {(control) => (
            <Input
              {...control}
              ref={codeRef}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
              required
            />
          )}
        </Field>
        {purpose.kind === "reset" && <PasswordField kind="new" error={form.errorOf("password")} />}
        <SubmitButton busy={form.busy}>{t(`code.submit.${purpose.kind}`)}</SubmitButton>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setResent(false);
              void form.run(resend);
            }}
          >
            {t("code.resend")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onBack}>
            {t("code.back")}
          </Button>
        </div>
      </AuthForm>
    </AuthPanel>
  );
}
