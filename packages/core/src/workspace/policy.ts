import type { memberships } from "@whimview/db/schema/workspace";

type Membership = typeof memberships.$inferSelect;
export type Role = Membership["role"];
export type SeatType = Membership["seatType"];
export type Member = Pick<Membership, "role" | "seatType">;

const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

/** 每个动作要求的最低角色；seat 表示还必须占用编辑席位。 */
const RULES = {
  "file.view": { role: "viewer" },
  "file.comment": { role: "viewer" },
  "file.edit": { role: "editor", seat: true },
  "workspace.manage": { role: "admin" },
  "members.manage": { role: "admin" },
  "billing.manage": { role: "owner" },
  "workspace.delete": { role: "owner" },
} as const satisfies Record<string, { role: Role; seat?: true }>;

export type WorkspaceAction = keyof typeof RULES;

/** 角色决定能管什么，席位决定能不能编辑，两者都满足才放行。 */
export function can(member: Member, action: WorkspaceAction): boolean {
  const rule: { role: Role; seat?: true } = RULES[action];
  return RANK[member.role] >= RANK[rule.role] && (!rule.seat || member.seatType === "edit");
}
