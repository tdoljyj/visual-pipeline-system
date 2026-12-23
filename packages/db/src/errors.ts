interface PostgresError {
  code: string;
  constraint?: string;
}

/** Drizzle 会把驱动的报错包一层，原始错误在 cause 里。 */
function postgresError(error: unknown): PostgresError | undefined {
  for (let e = error; e instanceof Error; e = e.cause) {
    if ("code" in e && typeof e.code === "string") return e as Error & PostgresError;
  }
  return undefined;
}

/** 是否撞上了指定的唯一约束。 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const e = postgresError(error);
  return e?.code === "23505" && e.constraint === constraint;
}
