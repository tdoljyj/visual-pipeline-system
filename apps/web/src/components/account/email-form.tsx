"use client";

import { Button } from "@whimview/ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { authRequest, checkEmail, type AuthErrorCode } from "../../auth-request.ts";
import { readCode, useAuthForm } from "../auth/auth-form.ts";
import { AuthForm, CodeField, EmailField, FormError, SubmitButton } from "../auth/parts.tsx";
import { Done, Section } from "./section.tsx";
import { useVerified } from "./verify.tsx";

/** 先往新邮箱发验证码，填对了才换。 */
export function EmailForm({ email }: { email: string }) {
  const t = useTranslations("settings.email");
  const tCode = useTranslations("auth.code");
  const router = useRouter();
  const form = useAuthForm();
  const verified = useVerified();
  const [input, setInput] = useState("");
  const [sent, setSent] = useState<"no" | "once" | "again">("no");
  const [changedTo, setChangedTo] = useState<string>();
  const codeRef = useRef<HTMLInputElement>(null);
  const newEmail = input.trim();

  useEffect(() => {
    if (sent !== "no") codeRef.current?.focus();
  }, [sent]);

  const send = async (): Promise<AuthErrorCode | null> => {
    setChangedTo(undefined);
    const invalid = checkEmail(newEmail);
    if (invalid) return invalid;
    if (newEmail.toLowerCase() === email.toLowerCase()) return "email_same";
    const result = await verified(() =>
      authRequest("/email-otp/request-email-change", { newEmail }),
    );
    if (!result.ok) return result.error;
    setSent(sent === "no" ? "once" : "again");
    form.idle();
    return null;
  };

  const confirm = async (data: FormData): Promise<AuthErrorCode | null> => {
    const otp = readCode(data);
    if (!otp) return "code_required";
    const result = await authRequest("/email-otp/change-email", { newEmail, otp });
    if (!result.ok) return result.error;
    setChangedTo(newEmail);
    setSent("no");
    setInput("");
    form.idle();
    router.refresh();
    return null;
  };

  return (
    <Section title={t("title")} intro={t("current", { email })}>
      <AuthForm id={form.id} onSubmit={form.onSubmit(sent === "no" ? send : confirm)}>
        <FormError>{form.formError}</FormError>
        {sent === "no" ? (
          <EmailField
            label={t("new")}
            value={input}
            onChange={setInput}
            error={form.errorOf("email")}
          />
        ) : (
          <>
            <p className="wrap-anywhere">{t("sent", { email: newEmail })}</p>
            <CodeField ref={codeRef} resent={sent === "again"} error={form.errorOf("code")} />
          </>
        )}
        <Done>{changedTo && t("changed", { email: changedTo })}</Done>
        <SubmitButton variant="secondary" busy={form.busy}>
          {t(sent === "no" ? "send" : "confirm")}
        </SubmitButton>
        {sent !== "no" && (
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void form.run(send)}>
              {tCode("resend")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSent("no")}>
              {tCode("back")}
            </Button>
          </div>
        )}
      </AuthForm>
    </Section>
  );
}
