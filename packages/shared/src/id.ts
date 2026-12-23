import { v7 } from "uuid";

declare const brand: unique symbol;
type Id<Name extends string> = string & { readonly [brand]: Name };

export type UserId = Id<"user">;
export type WorkspaceId = Id<"workspace">;
export type EventId = Id<"event">;
export type ProjectId = Id<"project">;
export type FileId = Id<"file">;
export type VersionId = Id<"version">;

/** 主键统一用 UUIDv7：按时间递增，索引友好，也不会暴露业务量。 */
export function newId<T extends string = string>(): T {
  return v7() as T;
}
