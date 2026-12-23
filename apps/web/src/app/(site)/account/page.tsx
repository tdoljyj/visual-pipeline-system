import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ProfileForm } from "../../../components/account/profile-form.tsx";
import { Section } from "../../../components/account/section.tsx";
import { PreferencePickers } from "../../../components/preference-pickers.tsx";
import { requireAccount } from "../../../server/auth.ts";
import { readTheme } from "../../../server/preferences.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("settings.profile"))("title") };
}

export default async function ProfilePage() {
  const [t, account, theme] = await Promise.all([
    getTranslations("settings.profile"),
    requireAccount(),
    readTheme(),
  ]);
  return (
    <>
      <h1 className="text-xl leading-tight">{t("title")}</h1>
      <div className="flex items-center gap-4">
        {account.image ? (
          // 图片在第三方那边，地址不固定，不走 Next 的图片优化。
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={account.image}
            alt={t("avatar")}
            width={64}
            height={64}
            referrerPolicy="no-referrer"
            className="size-16 shrink-0 rounded-full border border-line object-cover"
          />
        ) : (
          <span
            role="img"
            aria-label={t("avatar")}
            className="flex size-16 shrink-0 items-center justify-center rounded-full border border-line text-xl"
          >
            {Array.from(account.name)[0]?.toUpperCase()}
          </span>
        )}
        <p className="text-text-2">{t("avatarHint")}</p>
      </div>
      <ProfileForm name={account.name} occupation={account.occupation} />
      <Section title={t("display")}>
        <div className="flex flex-wrap gap-2">
          <PreferencePickers theme={theme} />
        </div>
      </Section>
    </>
  );
}
