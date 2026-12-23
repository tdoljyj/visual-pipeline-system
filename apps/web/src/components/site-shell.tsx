import type { ReactNode } from "react";
import { readTheme } from "../server/preferences.ts";
import { SiteHeader } from "./site-header.tsx";

/** 除了编辑器，所有页面都有的顶栏和限宽正文。 */
export async function SiteShell({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader theme={await readTheme()} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-content px-4 desk:px-6">
        {children}
      </main>
    </>
  );
}
