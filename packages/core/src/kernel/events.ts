import type { Transaction } from "@whimview/db";
import { outboxEvents } from "@whimview/db/schema/kernel";
import type { WorkspaceId } from "@whimview/shared";
import type { z } from "zod";

export interface EventDefinition<Payload = unknown> {
  /** 模块名加过去式动作，例如 identity.user_registered。 */
  type: string;
  schema: z.ZodType<Payload>;
}

export function defineEvent<Payload>(
  type: string,
  schema: z.ZodType<Payload>,
): EventDefinition<Payload> {
  return { type, schema };
}

/** 只接受事务：事件必须和它描述的业务改动一起提交、一起回滚。 */
export async function publish<Payload>(
  tx: Transaction,
  event: EventDefinition<Payload>,
  payload: Payload,
  workspaceId?: WorkspaceId,
): Promise<void> {
  await tx.insert(outboxEvents).values({
    type: event.type,
    payload: event.schema.parse(payload),
    workspaceId: workspaceId ?? null,
  });
}
