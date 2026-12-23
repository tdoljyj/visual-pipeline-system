import type { ComponentProps } from "react";

export interface ToolButtonProps extends ComponentProps<"button"> {
  label: string;
  shortcut?: string;
}

/** 编辑器里的小图标按钮。用鼠标点它不抢焦点，免得打断画布上的快捷键。 */
export function ToolButton({ label, shortcut, className = "size-9", ...rest }: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} ${shortcut}` : label}
      onMouseDown={(event) => event.preventDefault()}
      {...rest}
      className={`inline-flex flex-none cursor-pointer items-center justify-center rounded-sm text-text-2 hover:bg-row-hover hover:text-text disabled:pointer-events-none disabled:text-text-3 aria-pressed:bg-selected aria-pressed:text-text ${className}`}
    />
  );
}
