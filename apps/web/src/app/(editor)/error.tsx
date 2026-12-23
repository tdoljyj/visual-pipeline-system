"use client";

import type { ComponentProps } from "react";
import ErrorPage from "../(site)/error.tsx";

export default function EditorError(props: ComponentProps<typeof ErrorPage>) {
  return (
    <main id="main" tabIndex={-1}>
      <ErrorPage {...props} />
    </main>
  );
}
