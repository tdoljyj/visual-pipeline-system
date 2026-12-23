"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { RequestError, RequestResult } from "./request.ts";

/** 改完刷新列表，并说一声结果。同一时间只处理一个改动。 */
export function useChange() {
  const t = useTranslations("files");
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [notice, setNotice] = useState<{ tone: "succ" | "err"; text: string } | null>(null);
  const busy = running || refreshing;

  /** 抽屉里用：错误交给抽屉显示。 */
  const change = async (
    work: Promise<RequestResult>,
    done: string,
  ): Promise<RequestError | null> => {
    setRunning(true);
    setNotice(null);
    const result = await work;
    setRunning(false);
    if (!result.ok) return result.error;
    setNotice({ tone: "succ", text: done });
    startRefresh(() => router.refresh());
    return null;
  };

  /** 直接点的操作用：错误显示在列表上方。返回是否成功。 */
  const run = async (work: () => Promise<RequestResult>, done: string): Promise<boolean> => {
    if (busy) return false;
    const error = await change(work(), done);
    if (error) setNotice({ tone: "err", text: t(`errors.${error}`) });
    return !error;
  };

  return { busy, notice, change, run };
}
