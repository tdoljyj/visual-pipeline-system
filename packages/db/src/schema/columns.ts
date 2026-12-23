import { newId } from "@whimview/shared";
import { timestamp, uuid } from "drizzle-orm/pg-core";

export const primaryId = <T extends string>() =>
  uuid("id")
    .primaryKey()
    .$type<T>()
    .$defaultFn(() => newId<T>());

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const timestamps = {
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** 软删除：进回收站只记时间，30 天后由清理作业真正删除。 */
export const softDelete = { deletedAt: time("deleted_at") };

export { time };
