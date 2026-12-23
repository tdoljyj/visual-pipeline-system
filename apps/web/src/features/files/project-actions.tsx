"use client";

import { Menu } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useHydrated } from "../../components/auth/auth-form.ts";
import { NameSheet } from "./name-sheet.tsx";
import { Notice } from "./notice.tsx";
import { workspaceRequest } from "./request.ts";
import { useChange } from "./use-change.ts";

/** 项目页标题旁的操作：改名、归档或取消归档。 */
export function ProjectActions({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: { id: string; name: string; archived: boolean };
}) {
  const t = useTranslations("projects");
  const hydrated = useHydrated();
  const { notice, change, run } = useChange();
  const [renaming, setRenaming] = useState(false);
  const patch = (body: object) =>
    workspaceRequest(workspaceId, "PATCH", `/projects/${project.id}`, body);
  return (
    <>
      <Menu
        label={t("more")}
        disabled={!hydrated}
        items={[
          { label: t("rename"), onSelect: () => setRenaming(true) },
          {
            label: t(project.archived ? "unarchive" : "archive"),
            onSelect: () =>
              void run(
                () => patch({ archived: !project.archived }),
                t(project.archived ? "unarchived" : "archivedDone"),
              ),
          },
        ]}
      />
      <Notice notice={notice} />
      {renaming && (
        <NameSheet
          title={t("renameTitle")}
          submitLabel={t("save")}
          initial={project.name}
          onClose={() => setRenaming(false)}
          onSubmit={async (name) => {
            const error = await change(patch({ name }), t("renamed"));
            if (!error) setRenaming(false);
            return error;
          }}
        />
      )}
    </>
  );
}
