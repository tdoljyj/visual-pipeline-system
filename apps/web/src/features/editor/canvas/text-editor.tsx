"use client";

import { findNode, type NodeOf, type Point } from "@whimview/design-model";
import { textStyle } from "@whimview/renderer";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { useEditor, useStore } from "../state/context.ts";

/** 直接在画布上改字。 */
export function TextEditor() {
  const doc = useEditor((s) => s.doc);
  const editing = useEditor((s) => s.editing);
  const place = editing === null ? undefined : findNode(doc, editing);
  if (!place || !("text" in place.node)) return null;
  return <Box key={place.node.id} node={place.node} origin={place.origin} />;
}

function Box({ node, origin }: { node: NodeOf<"text" | "button" | "input">; origin: Point }) {
  const store = useStore();
  const t = useTranslations("editor");
  const input = useRef<HTMLTextAreaElement>(null);
  const block = node.type === "text";

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    // 不管怎么结束，下次改字都另算一步撤销。
    return () => store.seal();
  }, [store]);

  const finish = () => {
    if (store.state.editing === node.id) store.set({ editing: null });
  };

  return (
    <div
      data-editing
      className="absolute flex cursor-text"
      style={{
        left: origin.x,
        top: origin.y,
        width: node.width,
        height: node.height,
        alignItems: block ? "stretch" : "center",
        padding: block ? 0 : "0 12px",
      }}
    >
      {/* 原来的字先藏起来，只看输入框里的。id 只含字母、数字、下划线和短横。 */}
      <style>{`[data-node-id="${node.id}"]{color:transparent!important}`}</style>
      <textarea
        ref={input}
        aria-label={t("props.text")}
        className="field-sizing-content w-full resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
        style={textStyle(node)}
        rows={1}
        maxLength={20000}
        value={node.text}
        onChange={(event) => {
          const text = event.target.value;
          const patch = block
            ? { text, height: Math.max(node.height, event.target.scrollHeight) }
            : { text };
          store.change([{ type: "set", id: node.id, patch }], `text:${node.id}`);
        }}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const done = event.key === "Enter" && (event.ctrlKey || event.metaKey);
          if (event.key !== "Escape" && !done) return;
          event.preventDefault();
          finish();
        }}
      />
    </div>
  );
}
