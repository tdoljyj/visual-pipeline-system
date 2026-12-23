import { listFiles, TRASH_DAYS } from "@whimview/api";
import { EmptyState } from "@whimview/ui";
import type { Metadata } from "next";
import { getNow, getTranslations } from "next-intl/server";
import { TrashList } from "../../../../../features/files/trash-list.tsx";
import { requireWorkspace } from "../../../../../server/workspace.ts";

const DAY = 86_400_000;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trash"))("title") };
}

export default async function TrashPage({ params }: { params: Promise<{ workspace: string }> }) {
  const { db, workspace, actor } = await requireWorkspace((await params).workspace);
  const [t, now, { files, more }] = await Promise.all([
    getTranslations("trash"),
    getNow(),
    listFiles(db, actor, { view: "trash" }),
  ]);
  const daysLeft = (deletedAt: Date | null) => {
    const due = (deletedAt ?? now).getTime() + TRASH_DAYS * DAY;
    return Math.min(TRASH_DAYS, Math.max(0, Math.ceil((due - now.getTime()) / DAY)));
  };
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl leading-tight">{t("title")}</h1>
        <p className="text-text-2">{t("intro", { days: TRASH_DAYS })}</p>
      </div>
      {files.length === 0 && <EmptyState title={t("empty")} />}
      <TrashList
        workspaceId={workspace.id}
        files={files.map(({ id, name, deletedAt }) => ({
          id,
          name,
          daysLeft: daysLeft(deletedAt),
        }))}
      />
      {more && <p className="text-text-2">{t("more200")}</p>}
    </>
  );
}
