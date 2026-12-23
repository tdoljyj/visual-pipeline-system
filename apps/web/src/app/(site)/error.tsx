"use client";

import { Button, EmptyState } from "@whimview/ui";
import { useTranslations } from "next-intl";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("error");
  return (
    <div className="py-12">
      <EmptyState
        title={t("title")}
        description={error.digest ? t("descriptionWithId", { id: error.digest }) : t("description")}
        action={
          <Button variant="secondary" onClick={reset}>
            {t("retry")}
          </Button>
        }
      />
    </div>
  );
}
