import {
  apply,
  type DesignDocument,
  type DesignNode,
  findArtboard,
  findNode,
  LENGTH_MAX,
  type NodeType,
  type Op,
} from "@whimview/design-model";
import type { Guide } from "../canvas/snap.ts";
import { type Box, fit, type Size, type View } from "./view.ts";

export type Tool = "select" | "hand" | NodeType;

export interface EditorState {
  doc: DesignDocument;
  /** 选中的元素，或者单独一块画板。 */
  selection: readonly string[];
  /** 指针下面的元素。 */
  hover: string | null;
  tool: Tool;
  /** 正在画布上改字的元素。 */
  editing: string | null;
  /** 正在拖的选框，画布坐标。 */
  marquee: Box | null;
  /** 拖动时对齐了的参考线。 */
  guides: readonly Guide[];
  view: View;
  size: Size;
  canUndo: boolean;
  canRedo: boolean;
}

interface Entry {
  undo: Op[];
  redo: readonly Op[];
  key?: string | undefined;
}

const HISTORY_MAX = 500;

const round = (value: number) => Math.round(value * 100) / 100;
const bound = (value: number, min: number) =>
  round(Math.min(LENGTH_MAX, Math.max(min, Number.isFinite(value) ? value : min)));

/** 位置和尺寸收进允许的范围，免得存的时候被拒。 */
function bounded<T extends { x?: number; y?: number; width?: number; height?: number }>(
  value: T,
): T {
  const next = { ...value };
  if (next.x !== undefined) next.x = bound(next.x, -LENGTH_MAX);
  if (next.y !== undefined) next.y = bound(next.y, -LENGTH_MAX);
  if (next.width !== undefined) next.width = bound(next.width, 1);
  if (next.height !== undefined) next.height = bound(next.height, 1);
  return next;
}

function boundedOp(op: Op): Op {
  switch (op.type) {
    case "insert":
      return { ...op, node: bounded<DesignNode>(op.node) };
    case "set":
      return { ...op, patch: bounded(op.patch) };
    case "insertArtboard":
      return { ...op, artboard: bounded(op.artboard) };
    case "setArtboard":
      return { ...op, patch: bounded(op.patch) };
    case "remove":
    case "move":
    case "removeArtboard":
      return op;
  }
}

/** 编辑器的全部状态。设计稿只能经 change 改，每次改动都能撤销。 */
export class EditorStore {
  #state: EditorState;
  #undo: Entry[] = [];
  #redo: Entry[] = [];
  readonly #listeners = new Set<() => void>();
  /** Ctrl+C 复制的元素。 */
  clipboard: { nodes: readonly DesignNode[]; pasted: number } = { nodes: [], pasted: 0 };
  /** 正在进行的拖动；有它在时快捷键不生效，Esc 取消它。 */
  gesture: { cancel: () => void } | null = null;
  /** 只看不改：能平移缩放，别的都不生效。用来看以前的版本。 */
  readonly readOnly: boolean;

  constructor(doc: DesignDocument, { readOnly = false } = {}) {
    this.readOnly = readOnly;
    this.#state = {
      doc,
      selection: [],
      hover: null,
      tool: readOnly ? "hand" : "select",
      editing: null,
      marquee: null,
      guides: [],
      view: { x: 0, y: 0, scale: 1 },
      size: { width: 0, height: 0 },
      canUndo: false,
      canRedo: false,
    };
  }

  get state(): EditorState {
    return this.#state;
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  set(patch: Partial<Omit<EditorState, "doc" | "canUndo" | "canRedo">>) {
    this.#publish(patch);
  }

  select(...ids: string[]) {
    this.#publish({ selection: ids, editing: null });
  }

  /**
   * 改设计稿。同一个 key 连着用时只算一步：先退回上一次的改动，再执行新的，
   * 所以拖动时每次都按起点算。ops 为空就是取消。
   */
  change(ops: readonly Op[], key?: string) {
    if (this.readOnly) return;
    const last = this.#undo.at(-1);
    const again = key !== undefined && last?.key === key;
    const base = again ? apply(this.#state.doc, last.undo).doc : this.#state.doc;
    if (ops.length === 0) {
      if (again) this.#undo.pop();
      this.#publish({ doc: base });
      return;
    }
    const redo = ops.map(boundedOp);
    const { doc, undo } = apply(base, redo);
    if (again) this.#undo.pop();
    this.#undo.push({ undo, redo, key });
    if (this.#undo.length > HISTORY_MAX) this.#undo.shift();
    this.#redo = [];
    this.#publish({ doc });
  }

  /** 正在拖动或改字，这时不能把设计稿换掉。 */
  get busy(): boolean {
    return this.gesture !== null || this.#state.editing !== null;
  }

  /** 换成别处改过的设计稿。原来的撤销记录对不上新内容，一并清掉。 */
  replace(doc: DesignDocument) {
    this.#undo = [];
    this.#redo = [];
    this.#publish({ doc });
  }

  /** 一次连续的操作结束，之后同 key 的改动另算一步。 */
  seal() {
    const last = this.#undo.at(-1);
    if (last) last.key = undefined;
  }

  undo() {
    const entry = this.#undo.pop();
    if (!entry) return;
    entry.key = undefined;
    this.#redo.push(entry);
    this.#publish({ doc: apply(this.#state.doc, entry.undo).doc });
  }

  redo() {
    const entry = this.#redo.pop();
    if (!entry) return;
    this.#undo.push(entry);
    this.#publish({ doc: apply(this.#state.doc, entry.redo).doc });
  }

  /** 看到这些画板；不给就是全部。 */
  fit(ids?: readonly string[]) {
    const { doc, size } = this.#state;
    const boards = doc.pages.flatMap((p) => p.artboards);
    this.#publish({ view: fit(ids ? boards.filter((a) => ids.includes(a.id)) : boards, size) });
  }

  #publish(patch: Partial<EditorState>) {
    const next = {
      ...this.#state,
      ...patch,
      canUndo: this.#undo.length > 0,
      canRedo: this.#redo.length > 0,
      ...(this.readOnly && {
        selection: [],
        hover: null,
        tool: "hand" as const,
        editing: null,
        marquee: null,
      }),
    };
    // 撤销可能让选中的东西消失。
    if (patch.doc) {
      const exists = (id: string) => Boolean(findNode(next.doc, id) ?? findArtboard(next.doc, id));
      if (!next.selection.every(exists)) next.selection = next.selection.filter(exists);
      if (next.editing !== null && !exists(next.editing)) next.editing = null;
    }
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }
}
