import { Note } from "@whimview/ui";
import { useId, type ReactNode } from "react";

export function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 border-t border-line pt-6">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-lg leading-tight">
          {title}
        </h2>
        {intro && <p className="wrap-anywhere text-text-2">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** 操作成功的提示。容器一直在，读屏软件才会念出后来填进去的内容。 */
export function Done({ children }: { children: ReactNode }) {
  return <div role="status">{children && <Note tone="succ">{children}</Note>}</div>;
}
