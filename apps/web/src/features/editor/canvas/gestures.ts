import {
  artboards,
  containerAt,
  findArtboard,
  findNode,
  isAutoLayout,
  type NodeType,
  type Op,
  type Point,
} from "@whimview/design-model";
import {
  boxOfPlace,
  createNode,
  DEFAULT_SIZE,
  dropIndex,
  dropTarget,
  moveOps,
  nodesTouching,
  selectedPlaces,
} from "../state/actions.ts";
import type { EditorStore } from "../state/store.ts";
import { type Box, type Handle, resize, toWorld, union, zoomAt } from "../state/view.ts";
import { ALL_LINES, guidesFor, type Line, type Lines, snapDelta, snapTargets } from "./snap.ts";

export interface Modifiers {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** 按住 Ctrl 拖动时不吸附。 */
const free = (keys: Modifiers) => keys.ctrlKey || keys.metaKey;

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

const plus = <T extends Point>(a: T, b: Point): T => ({ ...a, x: a.x + b.x, y: a.y + b.y });

/** 离参考线多近就吸过去，屏幕像素。 */
const SNAP = 6;
const snapRange = (store: EditorStore) => SNAP / store.state.view.scale;

/** 吸到最近的线上并画出参考线，返回还要多挪多少。 */
function snap(store: EditorStore, box: Box, lines: Lines, targets: readonly Box[]): Point {
  const by = snapDelta(box, lines, targets, snapRange(store));
  store.set({ guides: guidesFor(plus(box, by), lines, targets) });
  return by;
}

function clearGuides(store: EditorStore) {
  if (store.state.guides.length > 0) store.set({ guides: [] });
}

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
      if (!dragging) return;
      clearGuides(store);
      store.change(ops(at, keys), "gesture");
    },
    end() {
      clearGuides(store);
      if (dragging) store.seal();
      else onClick?.();
    },
    cancel() {
      clearGuides(store);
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
  const ids = places.map((p) => p.node.id);
  const box = union(places.map(boxOfPlace));
  return editing(
    store,
    from,
    (at, keys) => {
      const pointer = toWorld(view, at);
      const target = dropTarget(doc, places, pointer, free(keys));
      let delta = roundedDelta(store, from, at);
      if (box && target && !free(keys) && !isAutoLayout(target.container)) {
        const targets = snapTargets(target.container, target.origin, ids);
        delta = plus(delta, snap(store, plus(box, delta), ALL_LINES, targets));
      }
      return moveOps(places, delta, pointer, target);
    },
    onClick,
  );
}

/** 画板之间互相对齐。 */
const otherArtboards = (store: EditorStore, id: string): Box[] =>
  artboards(store.state.doc).filter((a) => a.id !== id);

export function moveArtboard(store: EditorStore, from: Point, id: string): Gesture {
  const start = findArtboard(store.state.doc, id);
  const targets = otherArtboards(store, id);
  return editing(store, from, (at, keys) => {
    if (!start) return [];
    let next = plus(start, roundedDelta(store, from, at));
    if (!free(keys)) next = plus(next, snap(store, next, ALL_LINES, targets));
    return [{ type: "setArtboard", id, patch: { x: next.x, y: next.y } }];
  });
}

const edge = (handle: Handle, start: string, end: string): Line[] =>
  handle.includes(start) ? [0] : handle.includes(end) ? [1] : [];

export function resizeSelected(store: EditorStore, from: Point, handle: Handle): Gesture {
  const { doc, selection } = store.state;
  const id = selection[0] ?? "";
  const artboard = findArtboard(doc, id);
  const place = findNode(doc, id);
  const box = artboard ?? place?.node;
  /** 元素的位置相对容器，加上它才是画布坐标。 */
  const origin = place
    ? { x: place.origin.x - place.node.x, y: place.origin.y - place.node.y }
    : { x: 0, y: 0 };
  const targets = artboard
    ? otherArtboards(store, id)
    : place && !isAutoLayout(place.parent)
      ? snapTargets(place.parent, origin, [id])
      : [];
  const lines = { x: edge(handle, "w", "e"), y: edge(handle, "n", "s") };
  return editing(store, from, (at, keys) => {
    if (!box) return [];
    const { x, y, width, height } = box;
    const resized = (by: Point) => resize({ x, y, width, height }, handle, by, keys.shiftKey);
    const delta = roundedDelta(store, from, at);
    let next = resized(delta);
    // 保持比例时两条边互相牵着，吸附会打架。
    if (!free(keys) && !keys.shiftKey) {
      const by = snapDelta(plus(next, origin), lines, targets, snapRange(store));
      next = resized(plus(delta, by));
      store.set({ guides: guidesFor(plus(next, origin), lines, targets) });
    }
    // 只有真正拉过的方向改成固定大小，另一个方向照旧随内容或填满。
    const patch = {
      ...next,
      ...(next.width !== width && { sizeX: "fixed" as const }),
      ...(next.height !== height && { sizeY: "fixed" as const }),
    };
    return artboard
      ? [{ type: "setArtboard", id, patch: { ...patch, device: "custom" } }]
      : [{ type: "set", id, patch }];
  });
}

/** 从空白处拖出选框，碰到的都选中；keep 是按住 Shift 时原来就选中的。 */
export function marquee(
  store: EditorStore,
  from: Point,
  before: readonly string[],
  keep: readonly string[],
): Gesture {
  const { doc, view } = store.state;
  const start = toWorld(view, from);
  let dragging = false;
  return {
    move(at) {
      dragging ||= far(from, at);
      if (!dragging) return;
      const end = toWorld(view, at);
      const box = {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      };
      store.select(...new Set([...keep, ...nodesTouching(doc, box)]));
      store.set({ marquee: box });
    },
    end() {
      store.set({ marquee: null });
    },
    cancel() {
      if (dragging) store.select(...before);
      store.set({ marquee: null });
    },
  };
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
  const index = dropIndex(target, start);
  const targets = isAutoLayout(container) ? [] : snapTargets(container, origin);
  const node = createNode(type, name);
  const insert = (x: number, y: number, width: number, height: number): Op[] => [
    {
      type: "insert",
      parentId: container.id,
      index,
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
      let end = toWorld(view, at);
      if (!free(keys) && !keys.shiftKey) {
        const corner = { ...end, width: 0, height: 0 };
        end = plus(end, snap(store, corner, { x: [0], y: [0] }, targets));
      }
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
