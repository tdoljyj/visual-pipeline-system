import { getProject, listFiles, listProjects } from "@whimview/api";
import { EmptyState, Tag, TextLink } from "@whimview/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getNow, getTranslations } from "next-intl/server";
import { CreateFile } from "../../../../../../features/files/create-buttons.tsx";
import { FileList } from "../../../../../../features/files/file-list.tsx";
import { ProjectActions } from "../../../../../../features/files/project-actions.tsx";
import { orNotFound, readId, requireWorkspace } from "../../../../../../server/workspace.ts";

type ProjectId = Parameters<typeof getProject>[2];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("projects"))("title") };
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ workspace: string; projectId: string }>;
}) {
  const { workspace: slug, projectId } = await params;
  const { db, workspace, actor } = await requireWorkspace(slug);
  const project = await orNotFound(getProject(db, actor, readId<ProjectId>(projectId)));
  const [t, tFiles, now, { files, more }, projects] = await Promise.all([
    getTranslations("projects"),
    getTranslations("files"),
    getNow(),
    listFiles(db, actor, { view: "all", projectId: project.id }),
    listProjects(db, actor),
  ]);
  const archived = project.archivedAt !== null;
  return (
    <>
      <div className="flex flex-col gap-2">
        <TextLink asChild className="self-start">
          <Link href={`/${workspace.slug}/projects`}>{t("back")}</Link>
        </TextLink>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl leading-tight wrap-anywhere">{project.name}</h1>
          {archived && <Tag>{t("archived")}</Tag>}
          <ProjectActions
            workspaceId={workspace.id}
            project={{ id: project.id, name: project.name, archived }}
          />
          {!archived && (
            <div className="ml-auto">
              <CreateFile workspaceId={workspace.id} projectId={project.id} />
            </div>
          )}
        </div>
      </div>
      {files.length === 0 && (
        <EmptyState
          title={t("noFiles")}
          description={t(archived ? "archivedHint" : "noFilesHint")}
        />
      )}
      <FileList
        workspaceId={workspace.id}
        files={files}
        projects={projects.filter((item) => !item.archivedAt)}
        now={now}
      />
      {more && <p className="text-text-2">{tFiles("more200")}</p>}
    </>
  );
}
