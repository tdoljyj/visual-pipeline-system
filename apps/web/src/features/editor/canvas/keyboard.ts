import { findNode } from "@whimview/design-model";
import {
  arrange,
  copySelected,
  duplicateSelected,
  nudge,
  paste,
  removeSelected,
  selectAll,
  wrapSelected,
} from "../state/actions.ts";
import type { EditorStore, Tool } from "../state/store.ts";
import { zoomAt } from "../state/view.ts";

/** 焦点在这些地方时，按键归它们自己用。 */
const OWN_KEYS =
  "input, textarea, select, [contenteditable], [role=menu], [role=dialog], [role=listbox]";

const TOOLS: Partial<Record<string, Tool>> = { v: "select", h: "hand", f: "frame", t: "text" };
const ARROWS: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** 以画布正中为准缩放。 */
export function zoomBy(store: EditorStore, factor: number) {
  const { view, size } = store.state;
  store.set({ view: zoomAt(view, { x: size.width / 2, y: size.height / 2 }, factor) });
}
export const zoomTo = (store: EditorStore, scale: number) =>
  zoomBy(store, scale / store.state.view.scale);

/** 编辑器的快捷键。frameName 是新容器的名字。返回解除监听的函数。 */
export function attachKeyboard(store: EditorStore, frameName: string): () => void {
  /** 按住空格之前用的工具。 */
  let before: Tool | null = null;

  const release = () => {
    if (before) store.set({ tool: before });
    before = null;
  };

  /** 认得这个键就执行并返回 true。 */
  function withCtrl(key: string, shift: boolean): boolean {
    switch (key) {
      case "z":
        if (shift) store.redo();
        else store.undo();
        return true;
      case "y":
        store.redo();
        return true;
      case "a":
        selectAll(store);
        return true;
      case "d":
        duplicateSelected(store);
        return true;
      case "c":
        // 页面上选了别的文字，就让浏览器照常复制。
        if (getSelection()?.isCollapsed === false) return false;
        copySelected(store);
        return true;
      case "v":
        paste(store);
        return true;
      case "=":
      case "+":
        zoomBy(store, 1.25);
        return true;
      case "-":
        zoomBy(store, 0.8);
        return true;
      case "0":
        zoomTo(store, 1);
        return true;
      default:
        return false;
    }
  }

  function plain(event: KeyboardEvent, key: string, onButton: boolean): boolean {
    const arrow = ARROWS[event.key];
    if (arrow) {
      const step = event.shiftKey ? 10 : 1;
      nudge(store, arrow[0] * step, arrow[1] * step);
      return true;
    }
    if (event.shiftKey) {
      if (event.code === "Digit1") store.fit();
      else if (key === "a") wrapSelected(store, frameName);
      else return false;
      return true;
    }
    const tool = TOOLS[key];
    if (tool) {
      store.set({ tool });
      return true;
    }
    switch (key) {
      case "delete":
      case "backspace":
        removeSelected(store);
        return true;
      case "escape":
        if (store.state.tool === "select") store.select();
        else store.set({ tool: "select" });
        return true;
      case "[":
        arrange(store, -1);
        return true;
      case "]":
        arrange(store, 1);
        return true;
      case "enter": {
        const [id, other] = store.state.selection;
        const place = id && !other ? findNode(store.state.doc, id) : undefined;
        if (onButton || !place || place.locked || place.hidden || !("text" in place.node))
          return false;
        store.set({ editing: place.node.id });
        return true;
      }
      case " ":
        if (onButton) return false;
        before ??= store.state.tool;
        store.set({ tool: "hand", hover: null });
        return true;
      default:
        return false;
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    if (target?.closest(OWN_KEYS)) return;
    if (store.gesture) {
      if (event.key === "Escape") store.gesture.cancel();
      event.preventDefault();
      return;
    }
    const key = event.key.toLowerCase();
    const done =
      event.ctrlKey || event.metaKey
        ? withCtrl(key, event.shiftKey)
        : plain(event, key, target?.closest("button, a") != null);
    if (done) event.preventDefault();
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " ") release();
  };

  const abort = new AbortController();
  const { signal } = abort;
  window.addEventListener("keydown", onKeyDown, { signal });
  window.addEventListener("keyup", onKeyUp, { signal });
  window.addEventListener("blur", release, { signal });
  return () => abort.abort();
}
