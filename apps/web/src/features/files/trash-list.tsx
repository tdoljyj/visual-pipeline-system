"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { useHydrated } from "../../components/auth/auth-form.ts";
import { Notice } from "./notice.tsx";
import { workspaceRequest } from "./request.ts";
import { useChange } from "./use-change.ts";

export function TrashList({
  workspaceId,
  files,
}: {
  workspaceId: string;
  files: readonly { id: string; name: string; daysLeft: number }[];
}) {
  const t = useTranslations("trash");
  const hydrated = useHydrated();
  const { busy, notice, run } = useChange();
  const list = useRef<HTMLUListElement>(null);

  const restore = async (id: string) => {
    const done = await run(
      () => workspaceRequest(workspaceId, "POST", `/files/${id}/restore`),
      t("restored"),
    );
    if (done) list.current?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <Notice notice={notice} />
      <ul ref={list} tabIndex={-1} aria-label={t("title")} aria-busy={busy}>
        {files.map((file) => (
          <li key={file.id} className="flex items-center gap-2 border-b border-line py-2">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{file.name}</span>
              <span className="text-xs text-text-2">{t("daysLeft", { days: file.daysLeft })}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={!hydrated}
              aria-label={t("restoreName", { name: file.name })}
              onClick={() => void restore(file.id)}
            >
              {t("restore")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
