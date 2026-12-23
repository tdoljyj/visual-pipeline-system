import { listProjects } from "@whimview/api";
import { EmptyState } from "@whimview/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CreateProject } from "../../../../../features/files/create-buttons.tsx";
import { requireWorkspace } from "../../../../../server/workspace.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("projects"))("title") };
}

export default async function ProjectsPage({ params }: { params: Promise<{ workspace: string }> }) {
  const { db, workspace, actor } = await requireWorkspace((await params).workspace);
  const [t, projects] = await Promise.all([getTranslations("projects"), listProjects(db, actor)]);
  const groups = [
    { key: "active", title: null, items: projects.filter((project) => !project.archivedAt) },
    {
      key: "archived",
      title: t("archived"),
      items: projects.filter((project) => project.archivedAt),
    },
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl leading-tight">{t("title")}</h1>
        <CreateProject workspaceId={workspace.id} slug={workspace.slug} />
      </div>
      {projects.length === 0 && <EmptyState title={t("empty")} description={t("emptyHint")} />}
      {groups
        .filter(({ items }) => items.length > 0)
        .map(({ key, title, items }) => (
          <section key={key} className="flex flex-col gap-2">
            {title && <h2 className="text-md">{title}</h2>}
            <ul aria-label={title ?? t("title")}>
              {items.map((project) => (
                <li
                  key={project.id}
                  className="flex items-baseline gap-3 border-b border-line py-3"
                >
                  <Link
                    href={`/${workspace.slug}/projects/${project.id}`}
                    className="min-w-0 flex-1 truncate rounded-sm font-medium hover:underline"
                  >
                    {project.name}
                  </Link>
                  <span className="text-xs text-text-2">
                    {t("fileCount", { count: project.fileCount })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
