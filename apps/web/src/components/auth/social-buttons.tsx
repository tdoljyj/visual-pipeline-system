"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { authRequest, connectionQuery, type AuthErrorCode } from "../../auth-request.ts";
import type { SocialProvider } from "../../server/auth.ts";
import { useAuthForm, useHydrated } from "./auth-form.ts";
import { FormError } from "./parts.tsx";

export const PROVIDER_NAMES: Record<SocialProvider, string> = {
  google: "Google",
  github: "GitHub",
};

/** 跳去第三方的授权页。 */
export function follow(data: unknown): AuthErrorCode | null {
  const url = (data as { url?: unknown } | null)?.url;
  if (typeof url !== "string") return "unknown";
  window.location.assign(url);
  return null;
}

/** 用第三方账号登录或注册。没配置的不显示。 */
export function SocialButtons({ providers }: { providers: SocialProvider[] }) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const hydrated = useHydrated();
  if (providers.length === 0) return null;

  const start = async (provider: SocialProvider) => {
    const query = connectionQuery(window.location.search);
    const result = await authRequest("/sign-in/social", {
      provider,
      callbackURL: "/",
      errorCallbackURL: query ? `/sign-in?${query}` : "/sign-in",
    });
    return result.ok ? follow(result.data) : result.error;
  };

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-6">
      <FormError>{form.formError}</FormError>
      {providers.map((provider) => (
        <Button
          key={provider}
          variant="secondary"
          busy={form.busy}
          disabled={!hydrated}
          onClick={() => void form.run(() => start(provider))}
        >
          {t("social", { provider: PROVIDER_NAMES[provider] })}
        </Button>
      ))}
    </div>
  );
}
