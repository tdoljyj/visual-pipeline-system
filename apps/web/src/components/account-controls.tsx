"use client";

import { Button, TextLink } from "@whimview/ui";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { authRequest } from "../auth-request.ts";
import { useHydrated } from "./auth/auth-form.ts";

/** 顶栏里已登录的部分：名字（点开是账号设置）和退出。 */
export function AccountControls({ name }: { name: string }) {
  const t = useTranslations("account");
  const hydrated = useHydrated();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  // 页面渲染时不能改 Cookie，所以打开页面后请求一次，由接口顺延登录状态。失败不影响使用。
  useEffect(() => {
    void fetch("/api/auth/get-session").catch(() => undefined);
  }, []);

  const signOut = async () => {
    setState("busy");
    const result = await authRequest("/sign-out");
    if (result.ok) window.location.assign("/");
    else setState("failed");
  };

  return (
    <>
      <TextLink asChild className="max-w-[10rem] truncate" title={t("settings")}>
        <Link href="/account">{name}</Link>
      </TextLink>
      <Button
        variant="ghost"
        size="sm"
        disabled={!hydrated}
        busy={state === "busy"}
        onClick={() => void signOut()}
      >
        {t("signOut")}
      </Button>
      {state === "failed" && <span role="alert">{t("signOutFailed")}</span>}
    </>
  );
}
