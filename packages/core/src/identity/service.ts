import { type Database, isUniqueViolation } from "@whimview/db";
import { AppError, REGIONS, type RegionSignals, resolveRegion } from "@whimview/shared";
import { z } from "zod";
import { publish } from "../kernel/index.ts";
import { createWorkspace, type Workspace } from "../workspace/index.ts";
import { userRegistered } from "./events.ts";
import { insertUser, type User } from "./repo.ts";

export const registerInput = z.object({
  email: z.string().trim().pipe(z.email().max(254)),
  name: z.string().trim().min(1).max(80),
  region: z.enum(REGIONS).optional(),
});

/** 注册：账号、个人工作区和事件一起成功或一起失败，不会留下没有工作区的账号。 */
export async function registerUser(
  db: Database,
  input: z.input<typeof registerInput>,
  signals: RegionSignals = {},
): Promise<{ user: User; workspace: Workspace }> {
  const { email, name, region: choice } = registerInput.parse(input);
  try {
    return await db.transaction(async (tx) => {
      const user = await insertUser(tx, { email, name, region: resolveRegion(signals, choice) });
      const workspace = await createWorkspace(tx, { owner: user, name, kind: "personal" });
      await publish(tx, userRegistered, { userId: user.id, region: user.region });
      return { user, workspace };
    });
  } catch (error) {
    if (isUniqueViolation(error, "users_email_key")) {
      throw new AppError("conflict", "This email is already registered", { cause: error });
    }
    throw error;
  }
}
