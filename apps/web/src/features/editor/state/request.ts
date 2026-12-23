import { type DesignDocument, parseDocument } from "@whimview/design-model";
import type { RequestError } from "../../files/request.ts";

const CODES = ["invalid_request", "unauthenticated", "forbidden", "not_found", "conflict"] as const;

type Result<T> = ({ ok: true } & T) | { ok: false; error: RequestError };
export type LoadResult = Result<{ revision: number; document: DesignDocument | null }>;
export type SaveResult = Result<{ revision: number }>;

/** 页面关掉之后浏览器还肯替我们发完的请求，最多这么大。 */
const KEEPALIVE_MAX = 60_000;

async function send(
  workspaceId: string,
  fileId: string,
  init: RequestInit,
  path = "",
): Promise<Result<{ data: unknown }>> {
  try {
    const url = `/api/v1/workspaces/${workspaceId}/files/${fileId}/design${path}`;
    const response = await fetch(url, { cache: "no-store", ...init });
    const data: unknown = await response.json();
    if (response.ok) return { ok: true, data };
    const { error } = data as { error?: { code?: string } };
    return { ok: false, error: CODES.find((code) => code === error?.code) ?? "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export async function loadDesign(workspaceId: string, fileId: string): Promise<LoadResult> {
  const result = await send(workspaceId, fileId, {});
  if (!result.ok) return result;
  const { revision, document } = result.data as { revision: number; document: unknown };
  try {
    return { ok: true, revision, document: document === null ? null : parseDocument(document) };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** 现在的编号；查不到返回 null，下次再查。 */
export async function loadRevision(workspaceId: string, fileId: string): Promise<number | null> {
  const result = await send(workspaceId, fileId, {}, "/revision");
  return result.ok ? (result.data as { revision: number }).revision : null;
}

export async function saveDesign(
  workspaceId: string,
  fileId: string,
  revision: number,
  document: DesignDocument,
): Promise<SaveResult> {
  const body = JSON.stringify({ revision, document });
  const result = await send(workspaceId, fileId, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body,
    keepalive: new Blob([body]).size < KEEPALIVE_MAX,
  });
  return result.ok ? { ok: true, ...(result.data as { revision: number }) } : result;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export interface Version {
  id: string;
  revision: number;
  /** 起过名的一直留着，没起名的到期会删。 */
  name: string | null;
  savedAt: string;
  savedBy: string | null;
  agent: boolean;
}

/** 从新到旧的一页。before 是上一页最后一条的编号。 */
export async function loadVersions(
  workspaceId: string,
  fileId: string,
  before?: number,
): Promise<Result<{ versions: Version[]; more: boolean }>> {
  const query = before === undefined ? "" : `?before=${String(before)}`;
  const result = await send(workspaceId, fileId, {}, `/versions${query}`);
  return result.ok
    ? { ok: true, ...(result.data as { versions: Version[]; more: boolean }) }
    : result;
}

export async function loadVersion(
  workspaceId: string,
  fileId: string,
  versionId: string,
): Promise<Result<{ document: DesignDocument }>> {
  const result = await send(workspaceId, fileId, {}, `/versions/${versionId}`);
  if (!result.ok) return result;
  try {
    return { ok: true, document: parseDocument((result.data as { document: unknown }).document) };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** 把现在这一稿留成有名字的版本。 */
export const nameCurrent = (workspaceId: string, fileId: string, revision: number, name: string) =>
  send(workspaceId, fileId, json("POST", { revision, name }), "/versions");

/** 名字传 null 就是去掉。 */
export const renameVersion = (
  workspaceId: string,
  fileId: string,
  versionId: string,
  name: string | null,
) => send(workspaceId, fileId, json("PATCH", { name }), `/versions/${versionId}`);

export const restoreVersion = (
  workspaceId: string,
  fileId: string,
  versionId: string,
  revision: number,
) => send(workspaceId, fileId, json("POST", { revision }), `/versions/${versionId}/restore`);
