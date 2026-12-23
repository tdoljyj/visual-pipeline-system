"use client";

import { Button, Field, Input, Note } from "@whimview/ui";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { PASSWORD_MIN } from "../../auth-request.ts";
import { useHydrated } from "./auth-form.ts";

export function AuthPanel({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-[24rem] flex-col gap-6 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl leading-tight">{title}</h1>
        {intro && <p className="wrap-anywhere text-text-2">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** 登录类表单的外壳：校验和报错由页面自己做，浏览器的提示气泡不跟随界面语言。 */
export function AuthForm(props: Omit<ComponentProps<"form">, "method" | "noValidate">) {
  return <form {...props} method="post" noValidate className="flex flex-col gap-4" />;
}

export function FormError({ children }: { children: ReactNode }) {
  return children ? (
    <Note tone="err" role="alert">
      {children}
    </Note>
  ) : null;
}

export function EmailField({
  error,
  value,
  onChange,
}: {
  error: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("auth");
  return (
    <Field label={t("email")} error={error}>
      {(control) => (
        <Input
          {...control}
          name="email"
          type="email"
          autoComplete="email"
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

export function PasswordField({ error, kind }: { error: ReactNode; kind: "current" | "new" }) {
  const t = useTranslations("auth");
  return (
    <Field
      label={t(kind === "new" ? "newPassword" : "password")}
      hint={kind === "new" ? t("passwordHint", { min: PASSWORD_MIN }) : undefined}
      error={error}
    >
      {(control) => (
        <Input
          {...control}
          name="password"
          type="password"
          autoComplete={`${kind}-password`}
          required
        />
      )}
    </Field>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  const hydrated = useHydrated();
  return (
    <Button type="submit" busy={busy} disabled={!hydrated}>
      {children}
    </Button>
  );
}
