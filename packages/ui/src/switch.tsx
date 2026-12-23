"use client";

import { clsx } from "clsx";
import { Switch as Radix } from "radix-ui";
import type { ComponentProps } from "react";

export type SwitchProps = Omit<ComponentProps<typeof Radix.Root>, "asChild" | "children">;

export function Switch({ className, ...rest }: SwitchProps) {
  return (
    <Radix.Root {...rest} className={clsx("wv-switch", className)}>
      <Radix.Thumb className="wv-switch-thumb" />
    </Radix.Root>
  );
}
