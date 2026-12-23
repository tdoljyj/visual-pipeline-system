"use client";

import { artboards, type NodeType } from "@whimview/design-model";
import { ArtboardView } from "@whimview/renderer";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import { useEditor, useStore } from "../state/context.ts";
import { attachKeyboard } from "./keyboard.ts";
import { Overlay } from "./overlay.tsx";
import { attachPointer } from "./pointer.ts";
import { TextEditor } from "./text-editor.tsx";

const ARROW =
  'url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22M3.6%202.2l16.6%206.9a.6.6%200%200%201-.05%201.13l-6.9%202.1-2.1%206.9a.6.6%200%200%201-1.13.05z%22%20fill%3D%22%231E1E1C%22%20stroke%3D%22%23fff%22%20stroke-width%3D%221.5%22%20stroke-linejoin%3D%22round%22/%3E%3C/svg%3E") 4 3, default';

export function Canvas() {
  const store = useStore();
  const t = useTranslations("editor");
  const root = useRef<HTMLDivElement>(null);
  const tool = useEditor((s) => s.tool);

  useEffect(() => attachKeyboard(store, t("types.frame")), [store, t]);
  useEffect(
    () =>
      root.current
        ? attachPointer(root.current, store, (type: NodeType) => t(`types.${type}`))
        : undefined,
    [store, t],
  );
  useEffect(() => {
    if (!root.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      const first = store.state.size.width === 0;
      store.set({ size: { width, height } });
      if (first) store.fit();
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [store]);

  return (
    <div
      ref={root}
      role="application"
      aria-label={t("canvas")}
      tabIndex={0}
      className="absolute inset-0 touch-none overflow-hidden bg-canvas outline-none select-none focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-focus"
      style={{
        cursor: tool === "select" ? ARROW : tool === "hand" ? "grab" : "crosshair",
        backgroundImage: "radial-gradient(var(--c-canvas-dot) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      <World>
        <Artboards />
        <TextEditor />
      </World>
      <Overlay />
    </div>
  );
}

/** 只有它跟着平移缩放重画，里面的画板不用。 */
function World({ children }: { children: ReactNode }) {
  const { x, y, scale } = useEditor((s) => s.view);
  return (
    <div
      className="absolute top-0 left-0 origin-top-left"
      style={{ transform: `translate(${String(x)}px, ${String(y)}px) scale(${String(scale)})` }}
    >
      {children}
    </div>
  );
}

function Artboards() {
  const doc = useEditor((s) => s.doc);
  return artboards(doc).map((artboard) => (
    <div key={artboard.id} className="absolute" style={{ left: artboard.x, top: artboard.y }}>
      <ArtboardView artboard={artboard} />
    </div>
  ));
}
