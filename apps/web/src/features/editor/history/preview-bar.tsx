"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Autosave } from "../state/autosave.ts";
import { restoreVersion, type Version } from "../state/request.ts";
import type { EditorStore } from "../state/store.ts";
import { useVersionLabel } from "./label.ts";

export interface Preview {
  version: Version;
  store: EditorStore;
}

interface PreviewBarProps {
  file: { id: string; workspaceId: string };
  autosave: Autosave;
  version: Version;
  onBack: () => void;
  onRestored: () => void;
}

/** 看以前的版本时在画布上方：说明看的是哪一版，能退回或离开。 */
export function PreviewBar({ file, autosave, version, onBack, onRestored }: PreviewBarProps) {
  const t = useTranslations("editor.history");
  const label = useVersionLabel();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    setBusy(true);
    setError(null);
    if (await autosave.settle()) {
      const { id, workspaceId } = file;
      const result = await restoreVersion(workspaceId, id, version.id, autosave.revision);
      if (result.ok) {
        onRestored();
        return;
      }
      const { error: code } = result;
      const known = code === "conflict" || code === "not_found" || code === "forbidden";
      setError(t(`errors.${known ? code : "failed"}`));
    } else {
      setError(t("errors.unsaved"));
    }
    setBusy(false);
  };

  return (
    <div className="flex w-full max-w-120 flex-wrap items-center gap-2 rounded-md border border-line bg-bg p-3 text-sm">
      <div role="status" className="min-w-40 flex-1 wrap-anywhere">
        <p>{t("viewing", { name: label(version).title })}</p>
        {error && <p className="text-err">{error}</p>}
      </div>
      <Button size="sm" variant="secondary" onClick={onBack}>
        {t("back")}
      </Button>
      <Button size="sm" busy={busy} onClick={() => void restore()}>
        {t("restore")}
      </Button>
    </div>
  );
}
