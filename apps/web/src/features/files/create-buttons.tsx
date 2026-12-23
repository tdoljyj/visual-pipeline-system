"use client";

import { Button } from "@whimview/ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useHydrated } from "../../components/auth/auth-form.ts";
import { NameSheet } from "./name-sheet.tsx";
import { workspaceRequest } from "./request.ts";

/** 新建文件，建好直接打开。 */
export function CreateFile({
  workspaceId,
  projectId = null,
}: {
  workspaceId: string;
  projectId?: string | null;
}) {
  const t = useTranslations("files");
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button disabled={!hydrated} onClick={() => setOpen(true)}>
        {t("create")}
      </Button>
      {open && (
        <NameSheet
          title={t("create")}
          submitLabel={t("createSubmit")}
          initial={t("untitled")}
          onClose={() => setOpen(false)}
          onSubmit={async (name) => {
            const result = await workspaceRequest(workspaceId, "POST", "/files", {
              name,
              projectId,
            });
            if (!result.ok) return result.error;
            router.push(`/design/${result.id}`);
            return null;
          }}
        />
      )}
    </>
  );
}

/** 新建项目，建好进入项目。 */
export function CreateProject({ workspaceId, slug }: { workspaceId: string; slug: string }) {
  const t = useTranslations("projects");
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button disabled={!hydrated} onClick={() => setOpen(true)}>
        {t("create")}
      </Button>
      {open && (
        <NameSheet
          title={t("create")}
          submitLabel={t("createSubmit")}
          onClose={() => setOpen(false)}
          onSubmit={async (name) => {
            const result = await workspaceRequest(workspaceId, "POST", "/projects", { name });
            if (!result.ok) return result.error;
            router.push(`/${slug}/projects/${result.id}`);
            return null;
          }}
        />
      )}
    </>
  );
}
