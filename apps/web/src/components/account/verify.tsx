"use client";

import { Button, Sheet } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { authRequest, type AuthErrorCode, type AuthResult } from "../../auth-request.ts";
import { readCode, text, useAuthForm } from "../auth/auth-form.ts";
import { sendCode } from "../auth/code-step.tsx";
import { AuthForm, CodeField, FormError, PasswordField, SubmitButton } from "../auth/parts.tsx";

type Request = () => Promise<AuthResult>;

const VerifyContext = createContext<(request: Request) => Promise<AuthResult>>((request) =>
  request(),
);

/** 发一个敏感请求。接口说太久没验证身份时，先让用户再验一次，通过后自动重发。 */
export const useVerified = () => use(VerifyContext);

export function VerifyProvider({
  email,
  hasPassword,
  children,
}: {
  email: string;
  hasPassword: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("settings.verify");
  const [pending, setPending] = useState<{ done: (verified: boolean) => void } | null>(null);

  const verified = async (request: Request): Promise<AuthResult> => {
    const result = await request();
    if (result.ok || result.error !== "not_fresh") return result;
    const passed = await new Promise<boolean>((done) => setPending({ done }));
    setPending(null);
    return passed ? request() : result;
  };

  return (
    <VerifyContext value={verified}>
      {children}
      <Sheet
        title={t("title")}
        description={t("intro")}
        closeLabel={t("close")}
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) pending?.done(false);
        }}
      >
        <VerifyForm
          email={email}
          hasPassword={hasPassword}
          onVerified={() => pending?.done(true)}
        />
      </Sheet>
    </VerifyContext>
  );
}

function VerifyForm({
  email,
  hasPassword,
  onVerified,
}: {
  email: string;
  hasPassword: boolean;
  onVerified: () => void;
}) {
  const t = useTranslations("settings.verify");
  const tAuth = useTranslations("auth");
  const form = useAuthForm();
  const [method, setMethod] = useState<"password" | "code">(hasPassword ? "password" : "code");
  const [sent, setSent] = useState<"no" | "once" | "again">("no");
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sent !== "no") codeRef.current?.focus();
  }, [sent]);

  const send = async (): Promise<AuthErrorCode | null> => {
    const result = await sendCode("sign-in", email);
    if (!result.ok) return result.error;
    setSent(sent === "no" ? "once" : "again");
    form.idle();
    return null;
  };

  const submit = async (data: FormData): Promise<AuthErrorCode | null> => {
    if (method === "code" && sent === "no") return send();
    let result: AuthResult;
    if (method === "password") {
      const password = text(data, "password");
      if (!password) return "password_required";
      result = await authRequest("/sign-in/email", { email, password });
    } else {
      const otp = readCode(data);
      if (!otp) return "code_required";
      result = await authRequest("/sign-in/email-otp", { email, otp });
    }
    if (!result.ok) return result.error;
    onVerified();
    return null;
  };

  return (
    <AuthForm id={form.id} onSubmit={form.onSubmit(submit)}>
      <FormError>{form.formError}</FormError>
      {method === "password" ? (
        <PasswordField kind="current" error={form.errorOf("password")} />
      ) : (
        <>
          <p className="wrap-anywhere">{t(sent === "no" ? "sendIntro" : "sent", { email })}</p>
          {sent !== "no" && (
            <CodeField ref={codeRef} resent={sent === "again"} error={form.errorOf("code")} />
          )}
        </>
      )}
      <SubmitButton busy={form.busy}>
        {t(method === "code" && sent === "no" ? "send" : "submit")}
      </SubmitButton>
      <div className="flex flex-wrap gap-2">
        {method === "code" && sent !== "no" && (
          <Button variant="ghost" size="sm" onClick={() => void form.run(send)}>
            {tAuth("code.resend")}
          </Button>
        )}
        {hasPassword && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMethod(method === "password" ? "code" : "password")}
          >
            {t(method === "password" ? "useCode" : "usePassword")}
          </Button>
        )}
      </div>
    </AuthForm>
  );
}
