import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { Database } from "@whimview/db";
import {
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  users,
} from "@whimview/db/schema/identity";
import type { UserId } from "@whimview/shared";
import { and, desc, eq, isNull } from "drizzle-orm";

/** 正在请求连接的 Agent。除了 returnTo，都是对方自报的，不能当作已验证。 */
export interface ConnectionRequest {
  name: string | null;
  /** 同意后授权码会送到哪里，用来让用户认出是不是自己的 Agent。 */
  returnTo: string;
}

/** 已连接的 Agent。 */
export interface Connection {
  id: string;
  name: string | null;
  connectedAt: Date | null;
}

/** 同意页的查询串必须是本站签发且没过期的，否则返回 null。 */
export async function readConnectionRequest(
  db: Database,
  secret: string,
  query: string,
): Promise<ConnectionRequest | null> {
  if (!(await verifyOAuthQueryParams(query, secret))) return null;
  const params = new URLSearchParams(query);
  const redirect = params.get("redirect_uri");
  const [client] = await db
    .select({ name: oauthClients.name, disabled: oauthClients.disabled })
    .from(oauthClients)
    .where(eq(oauthClients.clientId, params.get("client_id") ?? ""));
  if (!client || client.disabled || !redirect || !URL.canParse(redirect)) return null;
  const url = new URL(redirect);
  return { name: client.name, returnTo: url.host || url.protocol };
}

export function listConnections(db: Database, userId: UserId): Promise<Connection[]> {
  return db
    .select({
      id: oauthConsents.id,
      name: oauthClients.name,
      connectedAt: oauthConsents.createdAt,
    })
    .from(oauthConsents)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
    .where(eq(oauthConsents.userId, userId))
    .orderBy(desc(oauthConsents.createdAt));
}

/** 断开连接，立刻生效：连同令牌一起删，还没到期的访问令牌由 isConnected 挡住。 */
export async function removeConnection(db: Database, userId: UserId, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(oauthConsents)
      .where(and(eq(oauthConsents.id, id), eq(oauthConsents.userId, userId)))
      .returning({ clientId: oauthConsents.clientId });
    if (!removed) return;
    for (const table of [oauthAccessTokens, oauthRefreshTokens]) {
      await tx
        .delete(table)
        .where(and(eq(table.clientId, removed.clientId), eq(table.userId, userId)));
    }
  });
}

/** 访问令牌自带有效期、不查库，所以每次请求再确认一遍：没断开连接，账号也没注销。 */
export async function isConnected(
  db: Database,
  userId: UserId,
  clientId: string,
): Promise<boolean> {
  const found = await db
    .select({ id: oauthConsents.id })
    .from(oauthConsents)
    .innerJoin(users, eq(users.id, oauthConsents.userId))
    .where(
      and(
        eq(oauthConsents.userId, userId),
        eq(oauthConsents.clientId, clientId),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  return found.length > 0;
}
