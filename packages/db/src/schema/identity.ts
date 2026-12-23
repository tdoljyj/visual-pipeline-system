import { REGIONS, type UserId } from "@whimview/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, softDelete, time, timestamps } from "./columns.ts";

export const users = pgTable(
  "users",
  {
    id: primaryId<UserId>(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    name: text("name").notNull(),
    image: text("image"),
    /** 职业，用户自己填，可空。 */
    occupation: text("occupation"),
    /** 所属地区，注册时由 resolveRegion 确定。 */
    region: text("region", { enum: REGIONS }).notNull(),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    // 同一邮箱只能有一个在用账号，不分大小写；注销后可以重新注册。
    uniqueIndex("users_email_key")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.deletedAt} is null`),
    check("users_region_check", sql`${t.region} in ('global', 'cn')`),
  ],
);

const userId = () =>
  uuid("user_id")
    .notNull()
    .$type<UserId>()
    .references(() => users.id, { onDelete: "cascade" });

// 以下四张表的列由 Better Auth 规定，改之前先看它的文档。

export const sessions = pgTable(
  "sessions",
  {
    id: primaryId<string>(),
    userId: userId(),
    token: text("token").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps,
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_expires_at_idx").on(t.expiresAt),
  ],
);

/** 一个用户的一种登录方式：密码（provider_id = credential）、Google、GitHub。 */
export const accounts = pgTable(
  "accounts",
  {
    id: primaryId<string>(),
    userId: userId(),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    /** 密码的哈希，只有密码登录才有。 */
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    ...timestamps,
  },
  (t) => [
    index("accounts_user_id_idx").on(t.userId),
    uniqueIndex("accounts_provider_account_key").on(t.providerId, t.accountId),
  ],
);

/** 邮箱验证码等一次性凭证，只存哈希。 */
export const verifications = pgTable(
  "verifications",
  {
    id: primaryId<string>(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    ...timestamps,
  },
  (t) => [
    index("verifications_identifier_idx").on(t.identifier),
    index("verifications_expires_at_idx").on(t.expiresAt),
  ],
);

/** 按 IP 和接口计数的限流。 */
export const rateLimits = pgTable("rate_limits", {
  id: primaryId<string>(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** 按账号计数的密码登录限流。不存邮箱原文：输错的邮箱也会进来。 */
export const signInAttempts = pgTable("sign_in_attempts", {
  emailHash: text("email_hash").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: time("expires_at").notNull(),
});
