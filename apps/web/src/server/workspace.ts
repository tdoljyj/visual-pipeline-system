import { type Actor, AppError, findPersonalWorkspace, findWorkspaceBySlug } from "@whimview/api";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getUser } from "./auth.ts";
import { getDatabase } from "./database.ts";

/** 网址第一段也可能是随便敲的，格式不像工作区就当没有这个页面，不必先登录。 */
const SLUG = /^[a-z0-9-]+-[0-9a-f]{8}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** 当前用户的个人工作区；没登录返回 undefined。 */
export async function getHomeWorkspace() {
  const user = await getUser();
  return user ? findPersonalWorkspace(getDatabase().db, user.id) : undefined;
}

export async function requireUser() {
  return (await getUser()) ?? redirect("/sign-in");
}

/** 网址里的工作区。没登录去登录页；不是成员和不存在一样，都是没有这个页面。 */
export const requireWorkspace = cache(async (slug: string) => {
  if (!SLUG.test(slug)) notFound();
  const user = await requireUser();
  const { db } = getDatabase();
  const workspace = (await findWorkspaceBySlug(db, slug, user.id)) ?? notFound();
  const actor: Actor = { workspaceId: workspace.id, userId: user.id };
  return { db, workspace, actor };
});

/** 网址里的编号格式不对就不用查库了。 */
export function readId<Id extends string>(value: string): Id {
  if (!UUID.test(value)) notFound();
  return value as Id;
}

export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    // 别人的东西和不存在的东西看起来一样，不透露它存在。
    if (error instanceof AppError && (error.code === "not_found" || error.code === "forbidden")) {
      notFound();
    }
    throw error;
  }
}
