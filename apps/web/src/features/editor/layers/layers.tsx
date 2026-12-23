"use client";

import { artboards, type DesignNode } from "@whimview/design-model";
import { ChevronDown, ChevronRight, Eye, EyeOff, Frame, Lock, LockOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { useEditor, useStore } from "../state/context.ts";
import { NODE_ICONS } from "../toolbar/node-icons.ts";
import { ToolButton } from "../toolbar/tool-button.tsx";

const ICON = { size: 14, strokeWidth: 1.5, "aria-hidden": true } as const;
const INDENT = 14;

export function Layers() {
  const doc = useEditor((s) => s.doc);
  const t = useTranslations("editor");
  const boards = artboards(doc);
  return (
    <>
      {boards.map((artboard) => (
        <ul key={artboard.id} className="pb-2">
          <Row
            id={artboard.id}
            name={artboard.name}
            depth={0}
            icon={<Frame {...ICON} />}
            nodes={artboard.children}
          />
        </ul>
      ))}
      {boards.every((a) => a.children.length === 0) && (
        <p className="px-4 py-2 text-xs text-text-2">{t("noLayers")}</p>
      )}
    </>
  );
}

function NodeRow({ node, depth }: { node: DesignNode; depth: number }) {
  const Icon = NODE_ICONS[node.type];
  return (
    <Row
      id={node.id}
      name={node.name}
      depth={depth}
      icon={<Icon {...ICON} />}
      nodes={node.type === "frame" ? node.children : undefined}
      flags={node}
    />
  );
}

interface RowProps {
  id: string;
  name: string;
  depth: number;
  icon: ReactNode;
  /** 能装别的元素的才有。 */
  nodes: readonly DesignNode[] | undefined;
  /** 画板没有显隐和锁定。 */
  flags?: { hidden: boolean; locked: boolean };
}

function Row({ id, name, depth, icon, nodes, flags }: RowProps) {
  const store = useStore();
  const t = useTranslations("editor.layer");
  const selected = useEditor((s) => s.selection.includes(id));
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const small = "size-6";

  const rename = (value: string) => {
    setRenaming(false);
    const next = value.trim();
    if (!next || next === name) return;
    store.change([{ type: flags ? "set" : "setArtboard", id, patch: { name: next } }]);
  };

  return (
    <li>
      <div
        className={`flex h-[34px] items-center gap-0.5 px-2 text-xs ${selected ? "bg-selected" : "hover:bg-row-hover"}`}
        onPointerEnter={() => flags && store.set({ hover: id })}
        onPointerLeave={() => store.set({ hover: null })}
      >
        {flags ? (
          <ToolButton
            className={small}
            label={t(flags.hidden ? "show" : "hide", { name })}
            onClick={() => store.change([{ type: "set", id, patch: { hidden: !flags.hidden } }])}
          >
            {flags.hidden ? <EyeOff {...ICON} /> : <Eye {...ICON} />}
          </ToolButton>
        ) : (
          <span className={small} />
        )}
        <span className="flex-none" style={{ width: depth * INDENT }} />
        {nodes && nodes.length > 0 ? (
          <ToolButton
            className={small}
            label={t(open ? "collapse" : "expand", { name })}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronDown {...ICON} /> : <ChevronRight {...ICON} />}
          </ToolButton>
        ) : (
          <span className={`${small} flex-none`} />
        )}
        {renaming ? (
          <input
            autoFocus
            aria-label={t("rename", { name })}
            className="h-6 min-w-0 flex-1 rounded-[4px] border border-focus bg-bg px-1 text-text outline-none"
            defaultValue={name}
            maxLength={200}
            onFocus={(event) => event.target.select()}
            onBlur={(event) => rename(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") rename(event.currentTarget.value);
              if (event.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <button
            type="button"
            aria-pressed={selected}
            className={`flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left ${flags?.hidden ? "text-text-2" : "text-text"}`}
            onClick={(event) => {
              const { selection } = store.state;
              // 画板只能单选，元素可以按住 Shift 多选。
              if (event.shiftKey && flags && !selection.some((s) => isArtboard(s))) {
                store.select(
                  ...(selected ? selection.filter((s) => s !== id) : [...selection, id]),
                );
              } else store.select(id);
            }}
            onDoubleClick={() => setRenaming(true)}
            onKeyDown={(event) => {
              if (event.key === "F2") setRenaming(true);
            }}
          >
            {icon}
            <span className="truncate">{name}</span>
          </button>
        )}
        {flags && (
          <ToolButton
            className={small}
            label={t(flags.locked ? "unlock" : "lock", { name })}
            onClick={() => store.change([{ type: "set", id, patch: { locked: !flags.locked } }])}
          >
            {flags.locked ? <Lock {...ICON} /> : <LockOpen {...ICON} />}
          </ToolButton>
        )}
      </div>
      {nodes && nodes.length > 0 && open && (
        <ul>
          {/* 上面的图层排在前面。 */}
          {nodes.toReversed().map((node) => (
            <NodeRow key={node.id} node={node} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );

  function isArtboard(other: string) {
    return artboards(store.state.doc).some((a) => a.id === other);
  }
}
