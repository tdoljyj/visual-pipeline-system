import {
  contains,
  findArtboard,
  findNode,
  type NodeType,
  type Point,
} from "@whimview/design-model";
import type { EditorStore } from "../state/store.ts";
import { type Handle, zoomAt } from "../state/view.ts";
import {
  create,
  type Gesture,
  marquee,
  moveArtboard,
  moveNodes,
  pan,
  pinch,
  resizeSelected,
} from "./gestures.ts";

/** 指针点到的最里层没锁的元素；锁住的往上找。 */
function nodeAt(store: EditorStore, target: Element | null): string | null {
  let element = target?.closest<HTMLElement>("[data-node-id]");
  while (element) {
    const id = element.dataset.nodeId ?? "";
    const place = findNode(store.state.doc, id);
    if (place && !place.locked) return id;
    element = element.parentElement?.closest<HTMLElement>("[data-node-id]");
  }
  return null;
}

/** 画布上的鼠标、触屏、触控笔和滚轮。返回解除监听的函数。 */
export function attachPointer(
  root: HTMLElement,
  store: EditorStore,
  nameOf: (type: NodeType) => string,
): () => void {
  const touches = new Map<number, Point>();
  let active: { id: number; gesture: Gesture } | null = null;
  let zooming: ReturnType<typeof pinch> | null = null;

  const point = (event: MouseEvent): Point => {
    const box = root.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const finish = (how: "end" | "cancel") => {
    const gesture = active?.gesture;
    active = null;
    store.gesture = null;
    gesture?.[how]();
  };

  function begin(event: PointerEvent, at: Point): Gesture | undefined {
    const { tool, selection, doc } = store.state;
    if (event.button === 1 || tool === "hand") return pan(store, at);
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle;
    if (handle) return resizeSelected(store, at, handle as Handle);
    if (tool !== "select") return create(store, at, tool, nameOf(tool));

    const title = target.closest<HTMLElement>("[data-artboard-title]")?.dataset.artboardTitle;
    if (title) {
      store.select(title);
      return moveArtboard(store, at, title);
    }
    const nodes = selection.filter((s) => !findArtboard(doc, s));
    const id = nodeAt(store, target);
    if (id) {
      if (event.shiftKey) {
        store.select(...(nodes.includes(id) ? nodes.filter((s) => s !== id) : [...nodes, id]));
        return undefined;
      }
      // 按在已选中的东西上先不改选中，这样能整组拖走；没拖动才改选点到的这个。
      const inside = selection.some((s) => {
        const node = findNode(doc, s)?.node;
        return s === id || (node && contains(node, id));
      });
      if (inside) return moveNodes(store, at, () => store.select(id));
      store.select(id);
      return moveNodes(store, at);
    }
    if (!event.shiftKey) {
      const artboard = target.closest<HTMLElement>("[data-artboard-id]")?.dataset.artboardId;
      store.select(...(artboard ? [artboard] : []));
    }
    if (event.pointerType === "touch") return pan(store, at);
    return marquee(store, at, selection, event.shiftKey ? nodes : []);
  }

  const onDown = (event: PointerEvent) => {
    if ((event.target as Element).closest("[data-editing]")) return;
    const at = point(event);
    if (event.pointerType === "touch") {
      touches.set(event.pointerId, at);
      const [a, b] = touches.values();
      if (a && b) {
        finish("cancel");
        zooming = touches.size === 2 ? pinch(store, a, b) : null;
        return;
      }
    }
    if (active || event.button > 1) return;
    root.setPointerCapture(event.pointerId);
    const gesture = begin(event, at);
    if (!gesture) return;
    active = { id: event.pointerId, gesture };
    store.gesture = { cancel: () => finish("cancel") };
  };

  const onMove = (event: PointerEvent) => {
    const at = point(event);
    if (touches.has(event.pointerId)) touches.set(event.pointerId, at);
    const [a, b] = touches.values();
    if (zooming && a && b) zooming(a, b);
    else if (active?.id === event.pointerId) active.gesture.move(at, event);
    else if (event.pointerType !== "touch" && event.buttons === 0) {
      const hover = store.state.tool === "select" ? nodeAt(store, event.target as Element) : null;
      if (hover !== store.state.hover) store.set({ hover });
    }
  };

  const onUp = (event: PointerEvent) => {
    touches.delete(event.pointerId);
    zooming = null;
    if (active?.id === event.pointerId) finish(event.type === "pointerup" ? "end" : "cancel");
  };

  const onLeave = () => {
    if (store.state.hover) store.set({ hover: null });
  };

  // 指针被捕获后双击事件的目标是画布本身，所以按坐标重新找。
  const onDoubleClick = (event: MouseEvent) => {
    if (store.state.tool !== "select") return;
    const id = nodeAt(store, document.elementFromPoint(event.clientX, event.clientY));
    const node = id === null ? undefined : findNode(store.state.doc, id)?.node;
    if (node && "text" in node) {
      store.select(node.id);
      store.set({ editing: node.id });
    }
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const { view, size } = store.state;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
    let dx = event.deltaX * unit;
    let dy = event.deltaY * unit;
    if (event.ctrlKey || event.metaKey) {
      const step = Math.min(25, Math.max(-25, dy));
      store.set({ view: zoomAt(view, point(event), Math.exp(-step * 0.01)) });
      return;
    }
    if (event.shiftKey && dx === 0) [dx, dy] = [dy, 0];
    store.set({ view: { ...view, x: view.x - dx, y: view.y - dy } });
  };

  // 不让中键启动浏览器自带的滚动。
  const onMouseDown = (event: MouseEvent) => {
    if (event.button === 1) event.preventDefault();
  };

  const abort = new AbortController();
  const { signal } = abort;
  root.addEventListener("pointerdown", onDown, { signal });
  root.addEventListener("pointermove", onMove, { signal });
  root.addEventListener("pointerup", onUp, { signal });
  root.addEventListener("pointercancel", onUp, { signal });
  root.addEventListener("pointerleave", onLeave, { signal });
  root.addEventListener("dblclick", onDoubleClick, { signal });
  root.addEventListener("mousedown", onMouseDown, { signal });
  root.addEventListener("wheel", onWheel, { signal, passive: false });
  return () => {
    finish("cancel");
    abort.abort();
  };
}
