import { ButtonLink, TextLink } from "@whimview/ui";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { mark } from "../mark.ts";
import type { Theme } from "../preferences.ts";
import { getUser } from "../server/auth.ts";
import { AccountControls } from "./account-controls.tsx";
import { PreferencePickers } from "./preference-pickers.tsx";

export async function SiteHeader({ theme }: { theme: Theme }) {
  const [t, user] = await Promise.all([getTranslations(), getUser()]);
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex min-h-12 w-full max-w-content flex-wrap items-center gap-x-4 gap-y-2 px-4 py-1 desk:px-6">
        <Link href="/" className="flex items-center gap-2 rounded-sm px-1 text-md font-medium">
          <Image src={mark} alt="" width={24} height={24} unoptimized />
          Whimview
        </Link>
        <nav aria-label={t("site.nav")}>
          <TextLink asChild>
            <Link href="/ui">{t("site.components")}</Link>
          </TextLink>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <PreferencePickers theme={theme} />
          {user ? (
            <AccountControls name={user.name} />
          ) : (
            <>
              <TextLink asChild>
                <Link href="/sign-in">{t("account.signIn")}</Link>
              </TextLink>
              <ButtonLink asChild variant="secondary" size="sm">
                <Link href="/sign-up">{t("account.signUp")}</Link>
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
