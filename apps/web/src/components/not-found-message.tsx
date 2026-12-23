import { ButtonLink, EmptyState } from "@whimview/ui";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function NotFoundMessage() {
  const t = await getTranslations("notFound");
  return (
    <div className="py-12">
      <h1 className="sr-only">{t("title")}</h1>
      <EmptyState
        title={t("title")}
        description={t("description")}
        action={
          <ButtonLink asChild variant="secondary">
            <Link href="/">{t("home")}</Link>
          </ButtonLink>
        }
      />
    </div>
  );
}
