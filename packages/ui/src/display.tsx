import { clsx } from "clsx";
import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

export interface TextLinkProps extends ComponentProps<"a"> {
  tone?: "default" | "accent";
  /** 把样式交给唯一的子元素，用于框架自带的 Link。 */
  asChild?: boolean;
}

export function TextLink({ tone = "default", asChild = false, className, ...rest }: TextLinkProps) {
  const Component = asChild ? Slot.Root : "a";
  return <Component {...rest} className={clsx("wv-link", className)} data-tone={tone} />;
}

export function Card({ className, ...rest }: ComponentProps<"div">) {
  return <div {...rest} className={clsx("wv-card", className)} />;
}

export interface TagProps extends ComponentProps<"span"> {
  variant?: "outline" | "fill" | "info";
}

export function Tag({ variant = "outline", className, ...rest }: TagProps) {
  return <span {...rest} className={clsx("wv-tag", className)} data-variant={variant} />;
}

export interface ChipProps extends ComponentProps<"button"> {
  selected?: boolean;
}

/** 可以点选的筛选项。只展示、不能点的用 Tag。 */
export function Chip({ selected = false, className, type = "button", ...rest }: ChipProps) {
  return (
    <button {...rest} type={type} className={clsx("wv-chip", className)} aria-pressed={selected} />
  );
}

export interface StatusProps extends ComponentProps<"span"> {
  /** attention 表示等人处理：一屏只给最先要处理的那一个。 */
  tone?: "neutral" | "succ" | "warn" | "err" | "attention";
}

export function Status({ tone = "neutral", className, ...rest }: StatusProps) {
  return <span {...rest} className={clsx("wv-status", className)} data-tone={tone} />;
}

export interface NoteProps extends Omit<ComponentProps<"div">, "title"> {
  tone?: "neutral" | "succ" | "warn" | "err";
  title?: ReactNode;
}

export function Note({ tone = "neutral", title, className, children, ...rest }: NoteProps) {
  return (
    <div {...rest} className={clsx("wv-note", className)} data-tone={tone}>
      {title && <div className="wv-note-title">{title}</div>}
      {children}
    </div>
  );
}

export interface Step {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  state: "pending" | "current" | "done" | "error";
}

export function Steps({ steps, label }: { steps: readonly Step[]; label: string }) {
  return (
    <ol className="wv-steps" aria-label={label}>
      {steps.map((step) => (
        <li
          key={step.id}
          className="wv-step"
          data-state={step.state}
          aria-current={step.state === "current" ? "step" : undefined}
        >
          <div className="wv-step-title">{step.title}</div>
          {step.description && <div className="wv-step-desc">{step.description}</div>}
        </li>
      ))}
    </ol>
  );
}

/** value 是 0 到 1；超出范围按边界算。 */
export function ProgressLine({ value, label }: { value: number; label: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className="wv-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div style={{ width: `${percent}%` }} />
    </div>
  );
}

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="wv-empty">
      <p className="wv-empty-title">{title}</p>
      {description && <p className="wv-empty-desc">{description}</p>}
      {action && <div className="wv-empty-action">{action}</div>}
    </div>
  );
}
