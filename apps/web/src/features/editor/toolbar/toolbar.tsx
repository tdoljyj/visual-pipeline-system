"use client";

import type { NodeType } from "@whimview/design-model";
import { Hand, Maximize, Minus, MousePointer2, Plus, Redo2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { zoomBy, zoomTo } from "../canvas/keyboard.ts";
import { addAtCenter } from "../state/actions.ts";
import { useEditor, useStore } from "../state/context.ts";
import { NODE_ICONS } from "./node-icons.ts";
import { ToolButton } from "./tool-button.tsx";

const ICON = { size: 18, strokeWidth: 1.5, "aria-hidden": true } as const;
const SHORTCUTS: Partial<Record<NodeType, string>> = { frame: "F", text: "T" };
const NODE_TYPES = Object.keys(NODE_ICONS) as NodeType[];

function Bar({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`pointer-events-auto flex items-center rounded-md border border-line bg-bg p-0.5 ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

export function Toolbar() {
  const store = useStore();
  const t = useTranslations("editor");
  const tool = useEditor((s) => s.tool);
  const canUndo = useEditor((s) => s.canUndo);
  const canRedo = useEditor((s) => s.canRedo);
  const percent = useEditor((s) => Math.round(s.view.scale * 100));

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 @container">
      <div className="relative flex flex-wrap-reverse items-end justify-center gap-2">
        {!store.readOnly && (
          <Bar label={t("tools.label")}>
            <ToolButton
              label={t("tools.select")}
              shortcut="V"
              aria-pressed={tool === "select"}
              onClick={() => store.set({ tool: "select" })}
            >
              <MousePointer2 {...ICON} />
            </ToolButton>
            <ToolButton
              label={t("tools.hand")}
              shortcut="H"
              aria-pressed={tool === "hand"}
              onClick={() => store.set({ tool: "hand" })}
            >
              <Hand {...ICON} />
            </ToolButton>
            {NODE_TYPES.map((type) => {
              const Icon = NODE_ICONS[type];
              const label = t(`types.${type}`);
              return (
                <ToolButton
                  key={type}
                  label={label}
                  shortcut={SHORTCUTS[type] ?? ""}
                  aria-pressed={tool === type}
                  onClick={(event) => {
                    // 用键盘按下的没法再去画布上点位置，直接放到中间。
                    if (event.detail === 0) addAtCenter(store, type, label);
                    else store.set({ tool: type });
                  }}
                >
                  <Icon {...ICON} />
                </ToolButton>
              );
            })}
          </Bar>
        )}
        <Bar
          label={t("tools.view")}
          className="@min-[800px]:absolute @min-[800px]:right-0 @min-[800px]:bottom-0"
        >
          <ToolButton
            label={t("tools.undo")}
            shortcut="Ctrl+Z"
            disabled={!canUndo}
            onClick={() => store.undo()}
          >
            <Undo2 {...ICON} />
          </ToolButton>
          <ToolButton
            label={t("tools.redo")}
            shortcut="Ctrl+Shift+Z"
            disabled={!canRedo}
            onClick={() => store.redo()}
          >
            <Redo2 {...ICON} />
          </ToolButton>
          <ToolButton
            label={t("tools.zoomOut")}
            shortcut="Ctrl+-"
            onClick={() => zoomBy(store, 0.8)}
          >
            <Minus {...ICON} />
          </ToolButton>
          <ToolButton
            label={t("tools.actualSize", { percent })}
            shortcut="Ctrl+0"
            className="h-9 w-12 text-xs tabular-nums"
            onClick={() => zoomTo(store, 1)}
          >
            {percent}%
          </ToolButton>
          <ToolButton
            label={t("tools.zoomIn")}
            shortcut="Ctrl++"
            onClick={() => zoomBy(store, 1.25)}
          >
            <Plus {...ICON} />
          </ToolButton>
          <ToolButton label={t("tools.fit")} shortcut="Shift+1" onClick={() => store.fit()}>
            <Maximize {...ICON} />
          </ToolButton>
        </Bar>
      </div>
    </div>
  );
}
