import { Note } from "@whimview/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConsentForm } from "../../../components/auth/consent-form.tsx";
import { AuthPanel } from "../../../components/auth/parts.tsx";
import { getAuth, getUser } from "../../../server/auth.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.consent"))("title") };
}

/** Agent 请求连接时，登录后到这里点同意。 */
export default async function ConsentPage({ searchParams }: PageProps<"/consent">) {
  const query = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([name, value]) =>
      [value ?? []].flat().map((item) => [name, item]),
    ),
  ).toString();
  const [t, user, request] = await Promise.all([
    getTranslations("auth.consent"),
    getUser(),
    getAuth().getConnectionRequest(query),
  ]);
  if (!request) {
    return (
      <AuthPanel title={t("title")}>
        <Note tone="err">{t("expired")}</Note>
      </AuthPanel>
    );
  }
  if (!user) redirect(`/sign-in?${query}`);
  return (
    <AuthPanel
      title={t("title")}
      intro={t("intro", { name: request.name ?? t("unnamed"), email: user.email })}
    >
      <ul className="flex list-disc flex-col gap-1 pl-5">
        <li>{t("canRead")}</li>
        <li>{t("canWrite")}</li>
      </ul>
      <Note>{t("check", { returnTo: request.returnTo })}</Note>
      <ConsentForm query={query} />
    </AuthPanel>
  );
}
