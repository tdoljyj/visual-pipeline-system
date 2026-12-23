import { clsx } from "clsx";
import { useId, type ComponentProps, type ReactNode } from "react";

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input {...rest} className={clsx("wv-input", className)} />;
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea {...rest} className={clsx("wv-input", className)} />;
}

export interface FieldControlProps {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  /** 有内容就算出错，替换掉提示。 */
  error?: ReactNode;
  /** 把收到的属性展开到输入控件上，标签、提示和报错就都关联好了。 */
  children: (control: FieldControlProps) => ReactNode;
}

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const message = error || hint;
  const messageId = `${id}-message`;
  return (
    <div className="wv-field">
      <label className="wv-label" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        "aria-describedby": message ? messageId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {message && (
        <p className="wv-hint" id={messageId} data-tone={error ? "err" : undefined}>
          {message}
        </p>
      )}
    </div>
  );
}
