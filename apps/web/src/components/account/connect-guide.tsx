"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useHydrated } from "../auth/auth-form.ts";
import { Section } from "./section.tsx";

/** 一段要粘到别处的文字，带复制按钮。复制不了时文字仍然可以手动选中。 */
function Snippet({ label, text }: { label: string; text: string }) {
  const t = useTranslations("settings.connections");
  const hydrated = useHydrated();
  const id = useId();
  const [result, setResult] = useState<"copied" | "copyFailed">();
  const copy = async () => {
    setResult(undefined);
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("copyFailed");
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="font-medium">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <code className="min-w-0 flex-1 basis-60 select-all wrap-anywhere">{text}</code>
        <Button
          variant="secondary"
          size="sm"
          disabled={!hydrated}
          aria-describedby={id}
          onClick={() => void copy()}
        >
          {t("copy")}
        </Button>
      </div>
      <span role="status" className="text-text-2">
        {result && t(result)}
      </span>
    </div>
  );
}

export function ConnectGuide({ url }: { url: string }) {
  const t = useTranslations("settings.connections");
  return (
    <Section title={t("connect")} intro={t("intro")}>
      <Snippet label={t("url")} text={url} />
      <Snippet
        label={t("claudeCode")}
        text={`claude mcp add --transport http --scope user whimview ${url}`}
      />
      <p className="text-text-2">{t("claudeCodeNext")}</p>
      <Snippet label={t("codex")} text={`codex mcp add whimview --url ${url}`} />
      <Snippet label={t("codexNext")} text="codex mcp login whimview" />
      <p className="text-text-2">{t("others")}</p>
    </Section>
  );
}
