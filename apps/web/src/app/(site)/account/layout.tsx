import type { ReactNode } from "react";
import { AccountNav } from "../../../components/account/account-nav.tsx";

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[36rem] flex-col gap-6 py-8">
      <AccountNav />
      {children}
    </div>
  );
}
