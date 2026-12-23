"use client";

import { Ellipsis } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useRef } from "react";
import { IconButton } from "./button.tsx";

export interface MenuItem {
  label: string;
  onSelect: () => void;
}

/** “更多操作”菜单。操作在菜单关掉、焦点回到按钮之后才执行，这样操作打开的抽屉关闭时焦点能回来。 */
export function Menu({
  label,
  items,
  disabled = false,
}: {
  label: string;
  items: readonly MenuItem[];
  disabled?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<MenuItem>(null);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild disabled={disabled}>
        <IconButton ref={trigger} label={label}>
          <Ellipsis size={20} strokeWidth={1.5} aria-hidden />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="wv-picker-menu"
          align="end"
          sideOffset={6}
          collisionPadding={16}
          onCloseAutoFocus={(event) => {
            const item = chosen.current;
            if (!item) return;
            chosen.current = null;
            event.preventDefault();
            trigger.current?.focus();
            item.onSelect();
          }}
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.label}
              className="wv-picker-option"
              onSelect={() => {
                chosen.current = item;
              }}
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
