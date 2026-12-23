"use client";

import type { Connection } from "@whimview/auth";
import { Button, Note } from "@whimview/ui";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { useHydrated } from "../auth/auth-form.ts";
import { FormError } from "../auth/parts.tsx";
import { Done, Section } from "./section.tsx";

async function disconnect(id: string): Promise<boolean> {
  try {
    return (await fetch(`/api/v1/connections/${id}`, { method: "DELETE" })).ok;
  } catch {
    return false;
  }
}

/** 已经同意过的 Agent。断开后它手里的凭证立刻失效。 */
export function Connections({ connections }: { connections: Connection[] }) {
  const t = useTranslations("settings.connections");
  const format = useFormatter();
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState<string>();
  const [removed, setRemoved] = useState<string>();
  const [failed, setFailed] = useState(false);

  const remove = async (id: string, name: string) => {
    setBusy(id);
    setRemoved(undefined);
    setFailed(false);
    if (await disconnect(id)) {
      setRemoved(name);
      router.refresh();
    } else {
      setFailed(true);
    }
    setBusy(undefined);
  };

  return (
    <Section title={t("connected")}>
      <FormError>{failed ? t("failed") : null}</FormError>
      <Done>{removed && t("disconnected", { name: removed })}</Done>
      {connections.length === 0 ? (
        <Note>{t("none")}</Note>
      ) : (
        <ul className="flex flex-col gap-2">
          {connections.map(({ id, connectedAt, ...connection }) => {
            const name = connection.name ?? t("unnamed");
            return (
              <li key={id} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium wrap-anywhere">{name}</span>
                  {connectedAt && (
                    <span className="text-text-2">
                      {t("since", { date: format.dateTime(connectedAt, { dateStyle: "medium" }) })}
                    </span>
                  )}
                </div>
                <Button
                  className="ml-auto"
                  variant="secondary"
                  size="sm"
                  busy={busy === id}
                  disabled={!hydrated || busy !== undefined}
                  onClick={() => void remove(id, name)}
                >
                  {t("disconnect", { name })}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
