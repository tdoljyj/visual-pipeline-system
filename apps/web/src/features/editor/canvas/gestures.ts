import {
  containerAt,
  findArtboard,
  findNode,
  type NodeType,
  type Op,
  type Point,
} from "@whimview/design-model";
import { createNode, DEFAULT_SIZE, moveOps, selectedPlaces } from "../state/actions.ts";
import type { EditorStore } from "../state/store.ts";
import { type Handle, resize, toWorld, zoomAt } from "../state/view.ts";

export interface Modifiers {
  shiftKey: boolean;
}

/** 从按下到松开的一次拖动，坐标都相对画布区域左上角。 */
export interface Gesture {
  move: (at: Point, keys: Modifiers) => void;
  end: () => void;
  cancel: () => void;
}

/** 手抖几个像素不算拖动。 */
const THRESHOLD = 3;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) >= THRESHOLD;

const roundedDelta = (store: EditorStore, from: Point, to: Point): Point => ({
  x: Math.round((to.x - from.x) / store.state.view.scale),
  y: Math.round((to.y - from.y) / store.state.view.scale),
});

/** 一边拖一边改设计稿，每次都从起点重算；取消就回到起点。 */
function editing(
  store: EditorStore,
  from: Point,
  ops: (at: Point, keys: Modifiers) => Op[],
  onClick?: () => void,
): Gesture {
  let dragging = false;
  return {
    move(at, keys) {
      dragging ||= far(from, at);
      if (dragging) store.change(ops(at, keys), "gesture");
    },
    end() {
      if (dragging) store.seal();
      else onClick?.();
    },
    cancel() {
      if (dragging) store.change([], "gesture");
    },
  };
}

export function pan(store: EditorStore, from: Point): Gesture {
  const { view } = store.state;
  return {
    move(at) {
      store.set({ view: { ...view, x: view.x + at.x - from.x, y: view.y + at.y - from.y } });
    },
    end: () => undefined,
    cancel: () => undefined,
  };
}

export function moveNodes(store: EditorStore, from: Point, onClick?: () => void): Gesture {
  const { doc, selection, view } = store.state;
  const places = selectedPlaces(doc, selection).filter((p) => !p.locked);
  return editing(
    store,
    from,
    (at) => moveOps(doc, places, roundedDelta(store, from, at), toWorld(view, at)),
    onClick,
  );
}

export function moveArtboard(store: EditorStore, from: Point, id: string): Gesture {
  const start = findArtboard(store.state.doc, id);
  return editing(store, from, (at) => {
    if (!start) return [];
    const d = roundedDelta(store, from, at);
    return [{ type: "setArtboard", id, patch: { x: start.x + d.x, y: start.y + d.y } }];
  });
}

export function resizeSelected(store: EditorStore, from: Point, handle: Handle): Gesture {
  const { doc, selection } = store.state;
  const id = selection[0] ?? "";
  const artboard = findArtboard(doc, id);
  const box = artboard ?? findNode(doc, id)?.node;
  return editing(store, from, (at, keys) => {
    if (!box) return [];
    const { x, y, width, height } = box;
    const next = resize(
      { x, y, width, height },
      handle,
      roundedDelta(store, from, at),
      keys.shiftKey,
    );
    return artboard
      ? [{ type: "setArtboard", id, patch: { ...next, device: "custom" } }]
      : [{ type: "set", id, patch: next }];
  });
}

/** 点一下放默认大小，拖动则按拖出的框。画板外面放不了，返回 undefined。 */
export function create(
  store: EditorStore,
  from: Point,
  type: NodeType,
  name: string,
): Gesture | undefined {
  const { doc, view } = store.state;
  const start = toWorld(view, from);
  const target = containerAt(doc, start);
  if (!target) return undefined;
  const { container, origin } = target;
  const node = createNode(type, name);
  const insert = (x: number, y: number, width: number, height: number): Op[] => [
    {
      type: "insert",
      parentId: container.id,
      index: container.children.length,
      node: {
        ...node,
        x: Math.round(x - origin.x),
        y: Math.round(y - origin.y),
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
      },
    },
  ];
  const drag = editing(
    store,
    from,
    (at, keys) => {
      const end = toWorld(view, at);
      let width = Math.abs(end.x - start.x);
      let height = Math.abs(end.y - start.y);
      if (keys.shiftKey) width = height = Math.max(width, height);
      const x = end.x < start.x ? start.x - width : start.x;
      const y = end.y < start.y ? start.y - height : start.y;
      return insert(x, y, width, height);
    },
    () => {
      const { width, height } = DEFAULT_SIZE[type];
      store.change(insert(start.x, start.y, width, height));
    },
  );
  return {
    ...drag,
    end() {
      drag.end();
      store.select(node.id);
      store.set({ tool: "select", editing: type === "text" ? node.id : null });
    },
  };
}

/** 双指：中点带着画布走，间距决定缩放。 */
export function pinch(store: EditorStore, a: Point, b: Point) {
  const { view } = store.state;
  const middle = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const distance = (p: Point, q: Point) => Math.max(1, Math.hypot(p.x - q.x, p.y - q.y));
  const from = middle(a, b);
  const length = distance(a, b);
  return (p: Point, q: Point) => {
    const zoomed = zoomAt(view, from, distance(p, q) / length);
    const to = middle(p, q);
    store.set({ view: { ...zoomed, x: zoomed.x + to.x - from.x, y: zoomed.y + to.y - from.y } });
  };
}
