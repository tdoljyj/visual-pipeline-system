import { REGIONS } from "@whimview/shared";
import { z } from "zod";
import { defineEvent } from "../kernel/index.ts";

/** 事件里不放邮箱和姓名：事件表会留存，个人信息用时再按 ID 读。 */
export const userRegistered = defineEvent(
  "identity.user_registered",
  z.object({ userId: z.uuid(), region: z.enum(REGIONS) }),
);
