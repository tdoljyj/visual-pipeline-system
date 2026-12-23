"use client";

import { Button } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authRequest } from "../../auth-request.ts";
import { useAuthForm, useHydrated } from "./auth-form.ts";
import { FormError } from "./parts.tsx";
import { follow } from "./social-buttons.tsx";

/** 同意或拒绝都会回到 Agent 那边，由它显示结果。 */
export function ConsentForm({ query }: { query: string }) {
  const t = useTranslations("auth.consent");
  const form = useAuthForm();
  const hydrated = useHydrated();
  const [answer, setAnswer] = useState<boolean>();

  const reply = (accept: boolean) => {
    setAnswer(accept);
    void form.run(async () => {
      const result = await authRequest("/oauth2/consent", { accept, oauth_query: query });
      return result.ok ? follow(result.data) : result.error;
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <FormError>{form.formError}</FormError>
      <Button
        busy={form.busy && answer === true}
        disabled={!hydrated || form.busy}
        onClick={() => reply(true)}
      >
        {t("accept")}
      </Button>
      <Button
        variant="secondary"
        busy={form.busy && answer === false}
        disabled={!hydrated || form.busy}
        onClick={() => reply(false)}
      >
        {t("decline")}
      </Button>
    </div>
  );
}
