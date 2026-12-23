import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getUser } from "../../../server/auth.ts";

/** 已经登录的人不需要再看登录、注册页。 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getUser()) redirect("/");
  return children;
}
