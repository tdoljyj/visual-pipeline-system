"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { IconButton } from "./button.tsx";

export interface SheetProps {
  /** 打开抽屉的按钮，关闭后焦点会回到它。 */
  trigger: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  closeLabel: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** 右侧抽屉。 */
export function Sheet({
  trigger,
  title,
  description,
  closeLabel,
  children,
  open,
  onOpenChange,
}: SheetProps) {
  return (
    <Dialog.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined ? {} : { onOpenChange })}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="wv-sheet-bg" />
        <Dialog.Content
          className="wv-sheet"
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <div className="wv-sheet-head">
            <div>
              <Dialog.Title className="wv-sheet-title">{title}</Dialog.Title>
              {description && (
                <Dialog.Description className="wv-sheet-desc">{description}</Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <IconButton label={closeLabel}>
                <X size={20} strokeWidth={1.5} aria-hidden />
              </IconButton>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
