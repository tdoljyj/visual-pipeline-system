import { z } from "zod";
import { defineEvent } from "../kernel/index.ts";

export const workspaceCreated = defineEvent(
  "workspace.created",
  z.object({
    workspaceId: z.uuid(),
    ownerId: z.uuid(),
    kind: z.enum(["personal", "team"]),
  }),
);
