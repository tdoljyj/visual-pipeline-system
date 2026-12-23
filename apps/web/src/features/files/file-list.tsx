"use client";

import { Button, IconButton, Menu, Sheet } from "@whimview/ui";
import { Star } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useHydrated } from "../../components/auth/auth-form.ts";
import { NAME_MAX, NameSheet } from "./name-sheet.tsx";
import { Notice } from "./notice.tsx";
import { workspaceRequest } from "./request.ts";
import { useChange } from "./use-change.ts";

export interface FileRow {
  id: string;
  name: string;
  projectId: string | null;
  projectName: string | null;
  updatedAt: Date;
  favorite: boolean;
}

export function FileList({
  workspaceId,
  files,
  projects,
  now,
}: {
  workspaceId: string;
  files: readonly FileRow[];
  /** 能移进去的项目，不含已归档的。 */
  projects: readonly { id: string; name: string }[];
  now: Date;
}) {
  const t = useTranslations("files");
  const format = useFormatter();
  const hydrated = useHydrated();
  const { busy, notice, change, run } = useChange();
  const [sheet, setSheet] = useState<{ kind: "rename" | "move"; file: FileRow } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const close = () => setSheet(null);

  const copyName = (name: string) => {
    const suffix = t("copySuffix");
    return `${name.slice(0, NAME_MAX - suffix.length)}${suffix}`;
  };
  const move = async (file: FileRow, projectId: string | null) => {
    close();
    await run(
      () => workspaceRequest(workspaceId, "PATCH", `/files/${file.id}`, { projectId }),
      t("moved"),
    );
  };
  const trash = async (file: FileRow) => {
    const done = await run(
      () => workspaceRequest(workspaceId, "DELETE", `/files/${file.id}`),
      t("trashed"),
    );
    // 这一行连同菜单按钮会消失，焦点放到列表上，不丢回页面开头。
    if (done) list.current?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <Notice notice={notice} />
      <ul ref={list} tabIndex={-1} aria-label={t("list")} aria-busy={busy}>
        {files.map((file) => (
          <li key={file.id} className="flex items-center gap-2 border-b border-line py-2">
            <div className="flex min-w-0 flex-1 flex-col">
              <Link
                href={`/design/${file.id}`}
                // 打开会记进“最近打开”，不能预先加载。
                prefetch={false}
                className="truncate rounded-sm font-medium hover:underline"
              >
                {file.name}
              </Link>
              <span className="truncate text-xs text-text-2">
                {file.projectName && `${file.projectName} · `}
                {now.getTime() - new Date(file.updatedAt).getTime() < 60_000
                  ? t("updatedNow")
                  : t("updated", { time: format.relativeTime(file.updatedAt, now) })}
              </span>
            </div>
            <IconButton
              label={t(file.favorite ? "unfavorite" : "favorite", { name: file.name })}
              disabled={!hydrated}
              onClick={() =>
                void run(
                  () =>
                    workspaceRequest(
                      workspaceId,
                      file.favorite ? "DELETE" : "PUT",
                      `/files/${file.id}/favorite`,
                    ),
                  t(file.favorite ? "unfavorited" : "favorited"),
                )
              }
            >
              <Star
                size={20}
                strokeWidth={1.5}
                fill={file.favorite ? "currentColor" : "none"}
                aria-hidden
              />
            </IconButton>
            <Menu
              label={t("more", { name: file.name })}
              disabled={!hydrated}
              items={[
                { label: t("rename"), onSelect: () => setSheet({ kind: "rename", file }) },
                {
                  label: t("copy"),
                  onSelect: () =>
                    void run(
                      () =>
                        workspaceRequest(workspaceId, "POST", `/files/${file.id}/copy`, {
                          name: copyName(file.name),
                        }),
                      t("copied"),
                    ),
                },
                { label: t("move"), onSelect: () => setSheet({ kind: "move", file }) },
                { label: t("trash"), onSelect: () => void trash(file) },
              ]}
            />
          </li>
        ))}
      </ul>
      {sheet?.kind === "rename" && (
        <NameSheet
          title={t("renameTitle")}
          submitLabel={t("save")}
          initial={sheet.file.name}
          onClose={close}
          onSubmit={async (name) => {
            const error = await change(
              workspaceRequest(workspaceId, "PATCH", `/files/${sheet.file.id}`, { name }),
              t("renamed"),
            );
            if (!error) close();
            return error;
          }}
        />
      )}
      {sheet?.kind === "move" && (
        <Sheet
          open
          onOpenChange={(open) => !open && close()}
          title={t("moveTitle")}
          description={sheet.file.name}
          closeLabel={t("close")}
        >
          <ul className="flex flex-col gap-2">
            {[{ id: null, name: t("noProject") }, ...projects]
              .filter(({ id }) => id !== sheet.file.projectId)
              .map(({ id, name }) => (
                <li key={id ?? ""}>
                  <Button
                    variant="secondary"
                    className="max-w-full"
                    onClick={() => void move(sheet.file, id)}
                  >
                    <span className="truncate">{name}</span>
                  </Button>
                </li>
              ))}
          </ul>
          {projects.every(({ id }) => id === sheet.file.projectId) && (
            <p className="mt-4 text-text-2">{t("noTarget")}</p>
          )}
        </Sheet>
      )}
    </div>
  );
}
