import { describe, expect, test } from "vitest";
import { can, type Role, type SeatType, type WorkspaceAction } from "./policy.ts";

const edit: [Role, SeatType][] = [
  ["owner", "edit"],
  ["admin", "edit"],
  ["editor", "edit"],
];
const managers: [Role, SeatType][] = [
  ["owner", "edit"],
  ["owner", "view"],
  ["admin", "edit"],
  ["admin", "view"],
];
const owners: [Role, SeatType][] = [
  ["owner", "edit"],
  ["owner", "view"],
];
const everyone: [Role, SeatType][] = (["owner", "admin", "editor", "viewer"] as const).flatMap(
  (role): [Role, SeatType][] => [
    [role, "edit"],
    [role, "view"],
  ],
);

/** 每个动作放行的全部组合；没列出的一律拒绝。 */
const allowed: Record<WorkspaceAction, [Role, SeatType][]> = {
  "file.view": everyone,
  "file.comment": everyone,
  "file.edit": edit,
  "workspace.manage": managers,
  "members.manage": managers,
  "billing.manage": owners,
  "workspace.delete": owners,
};

describe.each(Object.keys(allowed) as WorkspaceAction[])("%s", (action) => {
  test.each(everyone)("%s / %s 席位", (role, seatType) => {
    const expected = allowed[action].some(([r, s]) => r === role && s === seatType);
    expect(can({ role, seatType }, action)).toBe(expected);
  });
});
