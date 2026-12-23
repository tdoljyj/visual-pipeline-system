"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { TabLinks } from "./tab-links.tsx";

export function WorkspaceNav({ slug }: { slug: string }) {
  const t = useTranslations("workspace");
  const pathname = usePathname();
  const home = `/${slug}`;
  return (
    <TabLinks
      label={t("nav")}
      links={[
        { href: home, label: t("files"), current: pathname === home },
        {
          href: `${home}/projects`,
          label: t("projects"),
          current: pathname.startsWith(`${home}/projects`),
        },
        { href: `${home}/trash`, label: t("trash"), current: pathname === `${home}/trash` },
      ]}
    />
  );
}
