import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmailForm } from "../../../../components/account/email-form.tsx";
import { LinkedAccounts, type LinkError } from "../../../../components/account/linked-accounts.tsx";
import { PasswordForm } from "../../../../components/account/password-form.tsx";
import { VerifyProvider } from "../../../../components/account/verify.tsx";
import {
  enabledProviders,
  requireAccount,
  SOCIAL_PROVIDERS,
  type SocialProvider,
} from "../../../../server/auth.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("settings.security"))("title") };
}

function toLinkError(error: string | string[] | undefined): LinkError | undefined {
  if (!error) return undefined;
  if (error === "account_already_linked_to_different_user") return "taken";
  return error === "access_denied" ? "cancelled" : "failed";
}

const isSocial = (provider: string): provider is SocialProvider =>
  (SOCIAL_PROVIDERS as readonly string[]).includes(provider);

export default async function SecurityPage({ searchParams }: PageProps<"/account/security">) {
  const [t, account, { error }] = await Promise.all([
    getTranslations("settings.security"),
    requireAccount(),
    searchParams,
  ]);
  const { email, hasPassword } = account;
  return (
    <VerifyProvider email={email} hasPassword={hasPassword}>
      <h1 className="text-xl leading-tight">{t("title")}</h1>
      <PasswordForm hasPassword={hasPassword} />
      <EmailForm email={email} />
      <LinkedAccounts
        linked={account.linked.flatMap(({ id, provider }) =>
          isSocial(provider) ? [{ id, provider }] : [],
        )}
        providers={enabledProviders()}
        hasPassword={hasPassword}
        linkError={toLinkError(error)}
      />
    </VerifyProvider>
  );
}
