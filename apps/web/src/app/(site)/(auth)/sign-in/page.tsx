import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignInForm, type SocialError } from "../../../../components/auth/sign-in-form.tsx";
import { enabledProviders } from "../../../../server/auth.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.signIn"))("title") };
}

function toSocialError(error: string | string[] | undefined): SocialError | undefined {
  if (!error) return undefined;
  if (error === "account_not_linked") return "not_linked";
  return error === "access_denied" ? "cancelled" : "failed";
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { error } = await searchParams;
  return <SignInForm providers={enabledProviders()} socialError={toSocialError(error)} />;
}
