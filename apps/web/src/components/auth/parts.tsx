"use client";

import { Button, Field, Input, Note } from "@whimview/ui";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useRef,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import { connectionQuery, PASSWORD_MIN } from "../../auth-request.ts";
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

/** 登录、注册、找回密码之间的链接，带着 Agent 的连接请求一起走。 */
export function AuthLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const query = connectionQuery(useSearchParams().toString());
  return <Link {...props} href={query ? `${href}?${query}` : href} />;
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
  label,
  error,
  value,
  onChange,
}: {
  label?: string;
  error: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("auth");
  const input = useRef<HTMLInputElement>(null);
  // 网慢时，脚本还没接管页面，人（或浏览器自动填充）就已经填好了；补记下来，否则会被清空。
  const keepEarlyInput = useEffectEvent(() => {
    const early = input.current?.value;
    if (early && early !== value) onChange(early);
  });
  useEffect(() => keepEarlyInput(), []);
  return (
    <Field label={label ?? t("email")} error={error}>
      {(control) => (
        <Input
          {...control}
          ref={input}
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

export function PasswordField({
  error,
  kind,
  name = "password",
  label,
}: {
  error: ReactNode;
  kind: "current" | "new";
  name?: "password" | "current";
  label?: string;
}) {
  const t = useTranslations("auth");
  return (
    <Field
      label={label ?? t(kind === "new" ? "newPassword" : "password")}
      hint={kind === "new" ? t("passwordHint", { min: PASSWORD_MIN }) : undefined}
      error={error}
    >
      {(control) => (
        <Input
          {...control}
          name={name}
          type="password"
          autoComplete={`${kind}-password`}
          required
        />
      )}
    </Field>
  );
}

export function CodeField({
  error,
  resent,
  ref,
}: {
  error: ReactNode;
  resent: boolean;
  ref: Ref<HTMLInputElement>;
}) {
  const t = useTranslations("auth.code");
  return (
    <Field
      label={t("label")}
      hint={<span role="status">{t(resent ? "resent" : "hint")}</span>}
      error={error}
    >
      {(control) => (
        <Input
          {...control}
          ref={ref}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          required
        />
      )}
    </Field>
  );
}

export function SubmitButton({
  busy,
  variant = "primary",
  children,
}: {
  busy: boolean;
  variant?: "primary" | "secondary";
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  return (
    <Button type="submit" variant={variant} busy={busy} disabled={!hydrated}>
      {children}
    </Button>
  );
}
