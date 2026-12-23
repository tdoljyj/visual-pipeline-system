import { REGIONS, type UserId } from "@whimview/shared";
import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { primaryId, softDelete, timestamps } from "./columns.ts";

export const users = pgTable(
  "users",
  {
    id: primaryId<UserId>(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    name: text("name").notNull(),
    image: text("image"),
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
