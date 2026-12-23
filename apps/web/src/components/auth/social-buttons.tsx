"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { authRequest } from "../../auth-request.ts";
import type { SocialProvider } from "../../server/auth.ts";
import { useAuthForm, useHydrated } from "./auth-form.ts";
import { FormError } from "./parts.tsx";

const NAMES: Record<SocialProvider, string> = { google: "Google", github: "GitHub" };

/** 用第三方账号登录或注册。没配置的不显示。 */
export function SocialButtons({ providers }: { providers: SocialProvider[] }) {
  const t = useTranslations("auth");
  const form = useAuthForm();
  const hydrated = useHydrated();
  if (providers.length === 0) return null;

  const start = async (provider: SocialProvider) => {
    const result = await authRequest("/sign-in/social", {
      provider,
      callbackURL: "/",
      errorCallbackURL: "/sign-in",
    });
    if (!result.ok) return result.error;
    const url = (result.data as { url?: unknown } | null)?.url;
    if (typeof url !== "string") return "unknown";
    window.location.assign(url);
    return null;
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
          {t("social", { provider: NAMES[provider] })}
        </Button>
      ))}
    </div>
  );
}
