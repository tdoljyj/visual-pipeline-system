import { ButtonLink } from "@whimview/ui";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { mark } from "../../mark.ts";
import { getHomeWorkspace } from "../../server/workspace.ts";

/** 没登录看介绍，登录了直接进自己的工作区。 */
export default async function HomePage() {
  const workspace = await getHomeWorkspace();
  if (workspace) redirect(`/${workspace.slug}`);
  const t = await getTranslations();
  return (
    <section className="flex flex-col items-start gap-4 py-16">
      <Image src={mark} alt="" width={64} height={64} unoptimized priority />
      <h1 className="text-xxl leading-tight">Whimview</h1>
      <p className="max-w-read text-md text-text-2">{t("site.tagline")}</p>
      <p className="max-w-read text-text-3">{t("home.status")}</p>
      <ButtonLink asChild>
        <Link href="/ui">{t("home.components")}</Link>
      </ButtonLink>
    </section>
  );
}
