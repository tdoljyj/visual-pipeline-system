import { type FileView, listFiles, listProjects } from "@whimview/api";
import { Button, EmptyState, Input } from "@whimview/ui";
import type { Metadata } from "next";
import Form from "next/form";
import { getNow, getTranslations } from "next-intl/server";
import { CreateFile } from "../../../../features/files/create-buttons.tsx";
import { FileList } from "../../../../features/files/file-list.tsx";
import { TabLinks } from "../../../../features/workspace/tab-links.tsx";
import { requireWorkspace } from "../../../../server/workspace.ts";

const VIEWS = ["mine", "recent", "shared", "favorites"] as const satisfies readonly FileView[];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("workspace"))("files") };
}

export default async function FilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, workspace, actor } = await requireWorkspace((await params).workspace);
  const search = await searchParams;
  const view = VIEWS.find((name) => name === search["view"]) ?? "mine";
  // 数据库的文本不收零字节。
  const query = typeof search["q"] === "string" ? search["q"].replaceAll("\0", "").trim() : "";
  const [t, now, { files, more }, projects] = await Promise.all([
    getTranslations("files"),
    getNow(),
    listFiles(db, actor, query ? { view: "all", query } : { view }),
    listProjects(db, actor),
  ]);
  const home = `/${workspace.slug}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl leading-tight">{t("title")}</h1>
        <Form action={home} role="search" className="flex items-center gap-2">
          <Input
            key={query}
            type="search"
            name="q"
            aria-label={t("search")}
            placeholder={t("search")}
            defaultValue={query}
          />
          <Button type="submit" variant="secondary">
            {t("searchSubmit")}
          </Button>
        </Form>
        <CreateFile workspaceId={workspace.id} />
      </div>
      <TabLinks
        label={t("views.label")}
        links={VIEWS.map((name) => ({
          href: name === "mine" ? home : `${home}?view=${name}`,
          label: t(`views.${name}`),
          current: !query && name === view,
        }))}
      />
      {query && <h2 className="wrap-anywhere text-md">{t("results", { query })}</h2>}
      {files.length === 0 && (
        <EmptyState
          title={t(query ? "empty.search" : `empty.${view}`)}
          description={t(query ? "empty.searchHint" : `empty.${view}Hint`)}
        />
      )}
      {/* 空了也留着：最后一个文件删掉后，结果提示还在这里。 */}
      <FileList
        key={query ? "search" : view}
        workspaceId={workspace.id}
        files={files}
        projects={projects.filter((project) => !project.archivedAt)}
        now={now}
      />
      {more && <p className="text-text-2">{t("more200")}</p>}
    </>
  );
}
