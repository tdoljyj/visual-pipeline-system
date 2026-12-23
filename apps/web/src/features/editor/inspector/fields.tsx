"use client";

import { Switch } from "@whimview/ui";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useState } from "react";
import { useStore } from "../state/context.ts";

const CONTROL =
  "h-8 w-full min-w-0 rounded-sm border border-line bg-bg px-2 text-xs text-text outline-none hover:border-fld-hover focus-visible:border-focus";

/** 一行：左边名字，右边控件。 */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-16 flex-none text-xs text-text-2">{label}</span>
      {children}
    </label>
  );
}

interface DraftProps extends Omit<ComponentProps<"input">, "value" | "onChange"> {
  value: string;
  /** 每次输入都调用；内容不合格时不改设计稿，离开输入框就恢复原值。 */
  onInputText: (text: string) => void;
}

/** 边输入边生效的输入框，一次输入只算一步撤销。 */
export function Draft({ value, onInputText, ...rest }: DraftProps) {
  const store = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      className={CONTROL}
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value);
        onInputText(event.target.value);
      }}
      onBlur={() => {
        setDraft(null);
        store.seal();
      }}
      onKeyDown={(event) => {
        rest.onKeyDown?.(event);
        // 方向键改完数字后要显示新值，不是刚才打的字。
        if (event.defaultPrevented) setDraft(null);
        else if (event.key === "Enter" && !event.nativeEvent.isComposing)
          event.currentTarget.blur();
      }}
    />
  );
}

export interface NumberFieldProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}

export function NumberField({ label, value, min, max, onChange }: NumberFieldProps) {
  const commit = (next: number) =>
    onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next)));
  return (
    <Row label={label}>
      <Draft
        inputMode="decimal"
        value={String(value)}
        onInputText={(text) => {
          if (text.trim() !== "" && Number.isFinite(Number(text))) commit(Number(text));
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const step = event.shiftKey ? 10 : 1;
          commit(value + (event.key === "ArrowUp" ? step : -step));
        }}
      />
    </Row>
  );
}

const HEX = /^#?([0-9a-f]{6}(?:[0-9a-f]{2})?)$/i;

export interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  const t = useTranslations("editor.props");
  const store = useStore();
  return (
    <Row label={label}>
      <input
        type="color"
        aria-label={label}
        className="size-8 flex-none cursor-pointer rounded-sm border border-line bg-bg p-1"
        value={value.slice(0, 7)}
        // 色板只管颜色，原来的透明度留着。
        onChange={(event) => onChange(event.target.value + value.slice(7))}
        onBlur={() => store.seal()}
      />
      <Draft
        aria-label={t("hex", { name: label })}
        value={value}
        maxLength={9}
        spellCheck={false}
        onInputText={(text) => {
          const hex = HEX.exec(text.trim())?.[1];
          if (hex) onChange(`#${hex.toLowerCase()}`);
        }}
      />
    </Row>
  );
}

export interface OptionalColorFieldProps extends Omit<ColorFieldProps, "value" | "onChange"> {
  value: string | null;
  /** 打开开关时用的颜色。 */
  initial: string;
  onChange: (value: string | null) => void;
}

export function OptionalColorField({ label, value, initial, onChange }: OptionalColorFieldProps) {
  const t = useTranslations("editor.props");
  const store = useStore();
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        {value === null ? (
          <p className="flex h-8 items-center text-xs text-text-2">{label}</p>
        ) : (
          <ColorField label={label} value={value} onChange={onChange} />
        )}
      </div>
      <Switch
        aria-label={t("enable", { name: label })}
        checked={value !== null}
        onCheckedChange={(on) => {
          onChange(on ? initial : null);
          store.seal();
        }}
      />
    </div>
  );
}

export interface SelectFieldProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

export function SelectField<Value extends string>(props: SelectFieldProps<Value>) {
  const { label, value, options, onChange } = props;
  return (
    <Row label={label}>
      <select
        className={CONTROL}
        value={value}
        onChange={(event) => onChange(event.target.value as Value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Row>
  );
}

export interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function TextAreaField({ label, value, onChange }: TextAreaFieldProps) {
  const store = useStore();
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-text-2">{label}</span>
      <textarea
        className={`${CONTROL} h-auto resize-y py-1.5`}
        rows={3}
        maxLength={20000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => store.seal()}
      />
    </label>
  );
}
