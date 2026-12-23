import { randomBytes } from "node:crypto";
import type { Executor, Transaction } from "@whimview/db";
import { AppError, type Region, type UserId, type WorkspaceId } from "@whimview/shared";
import { publish } from "../kernel/index.ts";
import { workspaceCreated } from "./events.ts";
import { can, type Member, type WorkspaceAction } from "./policy.ts";
import { findMembership, insertMembership, insertWorkspace, type Workspace } from "./repo.ts";

/** 网址里的短名：取名称里的英文和数字，加随机后缀防重名；纯中文名落到 w-xxxxxxxx。 */
export function createSlug(name: string): string {
  const base = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return `${base || "w"}-${randomBytes(4).toString("hex")}`;
}

export interface NewWorkspace {
  owner: { id: UserId; region: Region };
  name: string;
  kind: "personal" | "team";
}

/** 建工作区、所有者成员和事件，三者同一个事务。 */
export async function createWorkspace(tx: Transaction, input: NewWorkspace): Promise<Workspace> {
  const workspace = await insertWorkspace(tx, {
    name: input.name,
    slug: createSlug(input.name),
    kind: input.kind,
    billingRegion: input.owner.region,
  });
  await insertMembership(tx, {
    workspaceId: workspace.id,
    userId: input.owner.id,
    role: "owner",
    seatType: "edit",
  });
  await publish(
    tx,
    workspaceCreated,
    { workspaceId: workspace.id, ownerId: input.owner.id, kind: input.kind },
    workspace.id,
  );
  return workspace;
}

/**
 * 所有进入工作区的操作先过这里。不是成员一律答“不存在”，
 * 不让外人试探出某个工作区是否存在。
 */
export async function authorize(
  db: Executor,
  workspaceId: WorkspaceId,
  userId: UserId,
  action: WorkspaceAction,
): Promise<Member> {
  const member = await findMembership(db, workspaceId, userId);
  if (!member) throw new AppError("not_found", "Workspace not found");
  if (!can(member, action)) throw new AppError("forbidden", "You don't have permission to do this");
  return member;
}
