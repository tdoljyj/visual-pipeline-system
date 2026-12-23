import { z } from "zod";

/** 读一个环境变量。报错只说名字，不带值：里面可能有密码。 */
export function readEnv<T>(name: string, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(process.env[name] || undefined);
  if (!parsed.success) throw new Error(`环境变量 ${name} 缺失或格式不对（参考 .env.example）`);
  return parsed.data;
}
