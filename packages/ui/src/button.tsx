"use client";

import { clsx } from "clsx";
import { Slot } from "radix-ui";
import type { ComponentProps, MouseEvent } from "react";

export interface ButtonProps extends ComponentProps<"button"> {
  /** 一屏最多一个 primary。 */
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  /** 正在处理：保留焦点，但不再响应点击，也不会重复提交表单。 */
  busy?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  busy = false,
  className,
  children,
  onClick,
  type = "button",
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy) event.preventDefault();
    else onClick?.(event);
  };
  return (
    <button
      {...rest}
      type={type}
      className={clsx("wv-btn", className)}
      data-variant={variant}
      data-size={size}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={handleClick}
    >
      {busy && <span className="wv-btn-dot" aria-hidden />}
      {children}
    </button>
  );
}

export interface ButtonLinkProps extends ComponentProps<"a"> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  /** 把样式交给唯一的子元素，用于框架自带的 Link。 */
  asChild?: boolean;
}

/** 长得像按钮的链接。跳转用它，不要用 Button 加 onClick。 */
export function ButtonLink({
  variant = "primary",
  size = "md",
  asChild = false,
  className,
  ...rest
}: ButtonLinkProps) {
  const Component = asChild ? Slot.Root : "a";
  return (
    <Component
      {...rest}
      className={clsx("wv-btn", className)}
      data-variant={variant}
      data-size={size}
    />
  );
}

export interface IconButtonProps extends Omit<ComponentProps<"button">, "aria-label"> {
  /** 只有图标，必须给读屏软件一个名字。 */
  label: string;
}

export function IconButton({ label, className, type = "button", ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={clsx("wv-iconbtn", className)}
      aria-label={label}
      title={label}
    />
  );
}
