import type { ReactNode } from "react";
import { WorkspaceNav } from "../../../../features/workspace/workspace-nav.tsx";
import { requireWorkspace } from "../../../../server/workspace.ts";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await requireWorkspace((await params).workspace);
  return (
    <div className="flex flex-col gap-6 py-6">
      <WorkspaceNav slug={workspace.slug} />
      {children}
    </div>
  );
}
