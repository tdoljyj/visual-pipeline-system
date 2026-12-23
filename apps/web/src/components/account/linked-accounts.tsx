"use client";

import { Button, Note, Status } from "@whimview/ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { authRequest, type AuthErrorCode } from "../../auth-request.ts";
import type { SocialProvider } from "../../server/auth.ts";
import { useAuthForm, useHydrated } from "../auth/auth-form.ts";
import { FormError } from "../auth/parts.tsx";
import { follow, PROVIDER_NAMES } from "../auth/social-buttons.tsx";
import { Done, Section } from "./section.tsx";
import { useVerified } from "./verify.tsx";

const PAGE = "/account/security";

export type LinkError = "taken" | "cancelled" | "failed";

export function LinkedAccounts({
  linked,
  providers,
  hasPassword,
  linkError,
}: {
  linked: { id: string; provider: SocialProvider }[];
  /** 已配置、可以绑定的。 */
  providers: SocialProvider[];
  hasPassword: boolean;
  /** 从第三方授权页回来时带的错误。 */
  linkError: LinkError | undefined;
}) {
  const t = useTranslations("settings.linked");
  const router = useRouter();
  const form = useAuthForm();
  const hydrated = useHydrated();
  const verified = useVerified();
  const hintId = useId();
  const [removed, setRemoved] = useState<SocialProvider>();
  const isLast = !hasPassword && linked.length === 1;
  const available = providers.filter((p) => !linked.some(({ provider }) => provider === p));

  const link = async (provider: SocialProvider): Promise<AuthErrorCode | null> => {
    const result = await verified(() =>
      authRequest("/link-social", { provider, callbackURL: PAGE, errorCallbackURL: PAGE }),
    );
    return result.ok ? follow(result.data) : result.error;
  };

  const unlink = async (id: string, provider: SocialProvider): Promise<AuthErrorCode | null> => {
    setRemoved(undefined);
    const result = await verified(() => authRequest("/unlink-account", { accountId: id }));
    if (!result.ok) return result.error;
    setRemoved(provider);
    form.idle();
    router.refresh();
    return null;
  };

  const row = "flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2";
  return (
    <Section title={t("title")} intro={t("intro")}>
      <FormError>
        {form.formError ?? (linkError && !removed ? t(`errors.${linkError}`) : null)}
      </FormError>
      <Done>{removed && t("unlinked", { provider: PROVIDER_NAMES[removed] })}</Done>
      {linked.length + available.length === 0 ? (
        <Note>{t("none")}</Note>
      ) : (
        <ul className="flex flex-col gap-2">
          {linked.map(({ id, provider }) => (
            <li key={id} className={row}>
              <span className="font-medium">{PROVIDER_NAMES[provider]}</span>
              <Status tone="succ">{t("on")}</Status>
              <Button
                className="ml-auto"
                variant="secondary"
                size="sm"
                busy={form.busy}
                disabled={!hydrated || isLast}
                aria-describedby={isLast ? hintId : undefined}
                onClick={() => void form.run(() => unlink(id, provider))}
              >
                {t("unlink", { provider: PROVIDER_NAMES[provider] })}
              </Button>
            </li>
          ))}
          {available.map((provider) => (
            <li key={provider} className={row}>
              <span className="font-medium">{PROVIDER_NAMES[provider]}</span>
              <Status>{t("off")}</Status>
              <Button
                className="ml-auto"
                variant="secondary"
                size="sm"
                busy={form.busy}
                disabled={!hydrated}
                onClick={() => void form.run(() => link(provider))}
              >
                {t("link", { provider: PROVIDER_NAMES[provider] })}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {isLast && (
        <p id={hintId} className="text-text-2">
          {t("last")}
        </p>
      )}
    </Section>
  );
}
