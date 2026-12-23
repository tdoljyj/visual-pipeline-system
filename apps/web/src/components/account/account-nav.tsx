"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const PAGES = [
  { href: "/account", key: "profile" },
  { href: "/account/security", key: "security" },
  { href: "/account/connections", key: "connections" },
] as const;

export function AccountNav() {
  const t = useTranslations("settings");
  const pathname = usePathname();
  return (
    <nav aria-label={t("nav")} className="flex flex-wrap gap-x-6 border-b border-line">
      {PAGES.map(({ href, key }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent py-2 text-text-2 aria-[current=page]:border-text aria-[current=page]:text-text"
        >
          {t(`${key}.title`)}
        </Link>
      ))}
    </nav>
  );
}
