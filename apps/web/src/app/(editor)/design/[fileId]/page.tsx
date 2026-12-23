import { openFile } from "@whimview/api";
import type { Metadata } from "next";
import { cache } from "react";
import { Editor } from "../../../../features/editor/editor.tsx";
import { getDatabase } from "../../../../server/database.ts";
import { orNotFound, readId, requireUser } from "../../../../server/workspace.ts";

type FileId = Parameters<typeof openFile>[2];
interface Props {
  params: Promise<{ fileId: string }>;
}

/** 标题和正文都要用，一次渲染只打开一次。 */
const open = cache(async (id: string) => {
  const user = await requireUser();
  return orNotFound(openFile(getDatabase().db, user.id, readId<FileId>(id)));
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await open((await params).fileId)).name };
}

export default async function DesignPage({ params }: Props) {
  const { id, workspaceId, name } = await open((await params).fileId);
  return <Editor file={{ id, workspaceId, name }} />;
}
