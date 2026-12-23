const CODES = ["invalid_request", "unauthenticated", "forbidden", "not_found", "conflict"] as const;
export type RequestError = (typeof CODES)[number] | "failed";
export type RequestResult = { ok: true; id: string | null } | { ok: false; error: RequestError };

/** 改工作区里的东西。path 是 /projects、/files 开头的部分。 */
export async function workspaceRequest(
  workspaceId: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: object,
): Promise<RequestResult> {
  try {
    const response = await fetch(`/api/v1/workspaces/${workspaceId}${path}`, {
      method,
      ...(body && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    if (response.status === 204) return { ok: true, id: null };
    const data = (await response.json()) as { id?: string; error?: { code?: string } };
    if (response.ok) return { ok: true, id: data.id ?? null };
    return { ok: false, error: CODES.find((code) => code === data.error?.code) ?? "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
