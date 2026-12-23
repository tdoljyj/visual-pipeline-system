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
