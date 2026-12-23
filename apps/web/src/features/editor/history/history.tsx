"use client";

import { Button, Menu } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { NameSheet } from "../../files/name-sheet.tsx";
import type { RequestError } from "../../files/request.ts";
import type { Autosave } from "../state/autosave.ts";
import {
  loadVersion,
  loadVersions,
  nameCurrent,
  renameVersion,
  type Version,
} from "../state/request.ts";
import { EditorStore } from "../state/store.ts";
import { useVersionLabel } from "./label.ts";
import type { Preview } from "./preview-bar.tsx";

interface List {
  versions: Version[];
  more: boolean;
}

/** 用刚取到的第一页换掉同一段，已经翻出来的更早的留着。 */
function withFirstPage(old: List | null, page: List): List {
  const last = page.versions.at(-1);
  const older = last ? (old?.versions.filter((v) => v.revision < last.revision) ?? []) : [];
  if (!old || older.length === 0) return page;
  return { versions: [...page.versions, ...older], more: old.more };
}

interface HistoryProps {
  file: { id: string; workspaceId: string };
  autosave: Autosave;
  /** 现在的编号；变了就重新取列表。 */
  revision: number;
  selected: string | null;
  /** null 是回到现在的内容。 */
  onSelect: (preview: Preview | null) => void;
}

/** 版本历史：点一条在画布上看，能起名。 */
export function History({ file, autosave, revision, selected, onSelect }: HistoryProps) {
  const { id, workspaceId } = file;
  const t = useTranslations("editor.history");
  const label = useVersionLabel();
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 正在起名的版本，或者现在的内容。 */
  const [naming, setNaming] = useState<Version | "current" | null>(null);
  /** 连着点几条时，只认最后点的。 */
  const wanted = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const page = await loadVersions(workspaceId, id);
    if (page.ok) setList((old) => withFirstPage(old, page));
    setError(page.ok ? null : t("errors.failed"));
  }, [workspaceId, id, t]);

  useEffect(() => {
    let left = false;
    void loadVersions(workspaceId, id).then((page) => {
      if (left) return;
      if (page.ok) setList((old) => withFirstPage(old, page));
      setError(page.ok ? null : t("errors.failed"));
    });
    return () => {
      left = true;
    };
  }, [workspaceId, id, t, revision]);

  const loadMore = async () => {
    const last = list?.versions.at(-1);
    if (!last || busy) return;
    setBusy(true);
    const page = await loadVersions(workspaceId, id, last.revision);
    setBusy(false);
    setError(page.ok ? null : t("errors.failed"));
    if (page.ok) {
      setList((old) => ({
        versions: [
          ...(old?.versions ?? []).filter((v) => v.revision >= last.revision),
          ...page.versions,
        ],
        more: page.more,
      }));
    }
  };

  const open = async (version: Version) => {
    wanted.current = version.id;
    const result = await loadVersion(workspaceId, id, version.id);
    if (wanted.current !== version.id) return;
    if (!result.ok) {
      setError(t(`errors.${result.error === "not_found" ? "not_found" : "failed"}`));
      return;
    }
    setError(null);
    onSelect({ version, store: new EditorStore(result.document, { readOnly: true }) });
  };

  const back = () => {
    wanted.current = null;
    onSelect(null);
  };

  const rename = async (version: Version, name: string | null): Promise<RequestError | null> => {
    const result = await renameVersion(workspaceId, id, version.id, name);
    if (!result.ok) return result.error;
    await refresh();
    return null;
  };

  const submitName = async (name: string): Promise<RequestError | null> => {
    let code: RequestError | null;
    if (naming === "current") {
      if (!(await autosave.settle())) return "failed";
      const result = await nameCurrent(workspaceId, id, autosave.revision, name);
      if (result.ok) await refresh();
      // 编号对不上是别处刚改过，过几秒会自己取回来。
      code = result.ok ? null : result.error === "conflict" ? "failed" : result.error;
    } else {
      code = naming && (await rename(naming, name));
    }
    if (!code) setNaming(null);
    return code;
  };

  return (
    <div className="flex flex-col gap-3 p-3 text-sm">
      <h2 className="font-medium">{t("title")}</h2>
      <p className="text-xs text-text-2">{t("hint")}</p>
      <Button
        size="sm"
        variant="secondary"
        disabled={revision === 0}
        onClick={() => setNaming("current")}
      >
        {t("nameCurrent")}
      </Button>
      <p role="status" className="text-text-2 empty:hidden">
        {error ?? (!list ? t("loading") : list.versions.length === 0 ? t("none") : null)}
      </p>
      <ul aria-label={t("title")} className="-mx-2 flex flex-col">
        <li>
          <Row title={t("current")} pressed={selected === null} onClick={back} />
        </li>
        {list?.versions.map((version) => {
          const { title, detail } = label(version);
          return (
            <li key={version.id} className="flex items-center">
              <Row
                title={title}
                detail={detail}
                pressed={selected === version.id}
                onClick={() => void open(version)}
              />
              <Menu
                label={t("actions", { name: title })}
                items={[
                  { label: t("rename"), onSelect: () => setNaming(version) },
                  ...(version.name === null
                    ? []
                    : [
                        {
                          label: t("unname"),
                          onSelect: () =>
                            void rename(version, null).then((code) => {
                              if (code) setError(t("errors.failed"));
                            }),
                        },
                      ]),
                ]}
              />
            </li>
          );
        })}
      </ul>
      {list?.more && (
        <Button size="sm" variant="ghost" busy={busy} onClick={() => void loadMore()}>
          {t("more")}
        </Button>
      )}
      {naming && (
        <NameSheet
          title={t("nameTitle")}
          submitLabel={t("save")}
          initial={naming === "current" ? "" : (naming.name ?? "")}
          onClose={() => setNaming(null)}
          onSubmit={submitName}
        />
      )}
    </div>
  );
}

interface RowProps {
  title: string;
  detail?: string;
  pressed: boolean;
  onClick: () => void;
}

function Row({ title, detail, pressed, onClick }: RowProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="flex min-h-10 w-full min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-sm px-2 py-1 text-left hover:bg-row-hover aria-pressed:bg-selected"
    >
      <span className="w-full truncate" title={title}>
        {title}
      </span>
      {detail && <span className="w-full truncate text-xs text-text-2">{detail}</span>}
    </button>
  );
}
