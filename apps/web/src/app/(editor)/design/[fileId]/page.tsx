import { openFile } from "@whimview/api";
import { ButtonLink, EmptyState } from "@whimview/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { getDatabase } from "../../../../server/database.ts";
import { orNotFound, readId, requireUser } from "../../../../server/workspace.ts";

type FileId = Parameters<typeof openFile>[2];
interface Props {
  params: Promise<{ fileId: string }>;
}

/** 标题和正文都要用，一次渲染只打开一次。 */
const open = cache(async (id: string) => {
  const user = await requireUser();
  return orNotFound(openFile(getDatabase().db, user.id, readId<FileId>(id)));
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await open((await params).fileId)).name };
}

/** 编辑器做好之前的占位。 */
export default async function DesignPage({ params }: Props) {
  const file = await open((await params).fileId);
  const t = await getTranslations("editor");
  return (
    <div className="flex flex-col gap-6 py-8">
      <h1 className="text-xl leading-tight wrap-anywhere">{file.name}</h1>
      <EmptyState
        title={t("title")}
        description={t("description")}
        action={
          <ButtonLink asChild variant="secondary">
            <Link href="/">{t("back")}</Link>
          </ButtonLink>
        }
      />
    </div>
  );
}
