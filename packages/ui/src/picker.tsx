"use client";

import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";

export interface PickerOption<Value extends string> {
  value: Value;
  label: string;
  description?: ReactNode;
}

export interface PickerProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly PickerOption<Value>[];
  onChange: (value: Value) => void;
  align?: "start" | "end";
  disabled?: boolean;
}

/** 从几个选项里选一个，按钮上直接显示当前值。 */
export function Picker<Value extends string>({
  label,
  value,
  options,
  onChange,
  align = "start",
  disabled = false,
}: PickerProps<Value>) {
  const current = options.find((option) => option.value === value);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="wv-picker" disabled={disabled}>
        <span className="wv-picker-label">{label}</span>
        <span className="wv-picker-value">{current?.label ?? value}</span>
        <ChevronDown className="wv-picker-chevron" size={14} strokeWidth={1.5} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="wv-picker-menu"
          align={align}
          sideOffset={6}
          collisionPadding={16}
        >
          <DropdownMenu.RadioGroup value={value} onValueChange={(next) => onChange(next as Value)}>
            {options.map((option) => (
              <DropdownMenu.RadioItem
                key={option.value}
                className="wv-picker-option"
                value={option.value}
                textValue={option.label}
              >
                <span className="wv-picker-tick">
                  <DropdownMenu.ItemIndicator>
                    <Check size={16} strokeWidth={1.5} aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </span>
                <span className="wv-picker-text">
                  <span className="wv-picker-name">{option.label}</span>
                  {option.description && (
                    <span className="wv-picker-desc">{option.description}</span>
                  )}
                </span>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
