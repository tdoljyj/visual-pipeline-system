import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { SignUpForm } from "../../../../components/auth/sign-up-form.tsx";
import { enabledProviders } from "../../../../server/auth.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.signUp"))("title") };
}

export default async function SignUpPage() {
  // 有哪些第三方登录看运行时的环境变量，不能在构建时定下来。
  await connection();
  return <SignUpForm providers={enabledProviders()} />;
}
