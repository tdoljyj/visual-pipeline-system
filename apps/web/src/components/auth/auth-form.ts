"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState, useSyncExternalStore, type SubmitEvent } from "react";
import {
  fieldOf,
  PASSWORD_MAX,
  PASSWORD_MIN,
  type AuthErrorCode,
  type AuthField,
} from "../../auth-request.ts";

const subscribe = () => () => undefined;

/** 页面脚本接管之前先禁用按钮：那时点了没反应，提交还会变成普通表单，密码不该那样发出去。 */
export const useHydrated = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

/**
 * 登录类表单共用的提交过程。work 返回错误就显示，并把焦点移到出错的输入框；
 * 返回 null 表示成功，此时页面会换步骤或跳走，所以保持“处理中”，防止重复提交。
 */
export function useAuthForm() {
  const t = useTranslations("auth.errors");
  const [busy, setBusy] = useState(false);
  // 每次失败都是新对象，同一个错误连着出现两次也会重新聚焦。
  const [failure, setFailure] = useState<{ code: AuthErrorCode } | null>(null);
  const id = useId();

  useEffect(() => {
    if (!failure) return;
    document.getElementById(id)?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [failure, id]);

  const run = async (work: () => Promise<AuthErrorCode | null>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const code = await work();
    if (!code) return;
    setFailure({ code });
    setBusy(false);
  };

  const failedField = failure && fieldOf(failure.code);
  const message = failure && t(failure.code, { min: PASSWORD_MIN, max: PASSWORD_MAX });
  return {
    id,
    busy,
    run,
    /** 成功但留在原地时，手动结束“处理中”。 */
    idle: () => setBusy(false),
    formError: failedField ? null : message,
    errorOf: (name: AuthField) => (failedField === name ? message : null),
    onSubmit:
      (work: (data: FormData, form: HTMLFormElement) => Promise<AuthErrorCode | null>) =>
      (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        void run(() => work(data, form));
      },
  };
}

export const text = (data: FormData, name: AuthField) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** 验证码常带着空格一起粘进来。 */
export const readCode = (data: FormData) => text(data, "code").replace(/\s/g, "");
