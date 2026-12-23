import {
  type ArtboardPatch,
  type DesignDocument,
  type DesignNode,
  LENGTH_MAX,
  type NodePatch,
} from "./schema.ts";
import { artboards, type Container } from "./tree.ts";

/** 子元素的位置由它来排，手动改 x、y 不起作用。 */
export const isAutoLayout = (item: object): item is Container =>
  "layout" in item && item.layout !== "none";

/** 手动改了宽或高，那个方向就不再随内容或填满。 */
export const fixedSize = <T extends NodePatch | ArtboardPatch>(patch: T): T => ({
  ...(patch.width !== undefined && { sizeX: "fixed" }),
  ...(patch.height !== undefined && { sizeY: "fixed" }),
  ...patch,
});

const round = (value: number) =>
  Math.round(Math.min(LENGTH_MAX, Math.max(-LENGTH_MAX, value)) * 100) / 100;
const roundLength = (value: number) => Math.max(1, round(value));

type Axis = "x" | "y";
const AXES = ["x", "y"] as const;
const LENGTH = { x: "width", y: "height" } as const;
const SIZING = { x: "sizeX", y: "sizeY" } as const;
const PADDING = { x: "paddingX", y: "paddingY" } as const;

type Box = Record<Axis, number>;
type Item = Container | DesignNode;

const ownSize = (item: Item): Box => ({ x: item.width, y: item.height });
const mainAxis = (item: Container): Axis => (item.layout === "row" ? "x" : "y");
/** 隐藏的不占地方。 */
const shown = (item: Container) => item.children.filter((c) => !c.hidden);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

type Move =
  | { type: "set"; id: string; patch: NodePatch }
  | { type: "setArtboard"; id: string; patch: ArtboardPatch };

/** 已经排好的容器。改动总是换新对象，所以没变的不用再算。 */
const settled = new WeakSet<object>();

/** 从里往外算随内容的尺寸，记进 sizes。横竖两个方向互不影响。 */
function hug(item: Item, sizes: Map<Item, Box>): Box {
  const own = ownSize(item);
  if (!("children" in item) || settled.has(item)) return own;
  for (const child of item.children) hug(child, sizes);
  const nodes = shown(item);
  // 空容器没有内容可随，保持原来的大小。
  if (isAutoLayout(item) && nodes.length > 0) {
    for (const axis of AXES) {
      if (item[SIZING[axis]] !== "hug") continue;
      const length = (n: DesignNode) => (sizes.get(n) ?? ownSize(n))[axis];
      let content: number;
      if (axis === mainAxis(item)) {
        content = sum(nodes.map(length)) + item.gap * (nodes.length - 1);
      } else {
        // 要填满的跟着别人走；全都要填满时按现在最大的算。
        const others = nodes.filter((n) => n[SIZING[axis]] !== "fill");
        content = Math.max(...(others.length > 0 ? others : nodes).map(length));
      }
      own[axis] = roundLength(content + item[PADDING[axis]] * 2);
    }
  }
  sizes.set(item, own);
  return own;
}

/** 容器大小定了以后，排出子元素的位置和大小。 */
function arrange(item: Container, box: Box, sizes: Map<Item, Box>) {
  const main = mainAxis(item);
  const cross = main === "x" ? "y" : "x";
  const nodes = shown(item).map((node) => ({
    node,
    size: { ...(sizes.get(node) ?? ownSize(node)) },
  }));
  const mainRoom = box[main] - item[PADDING[main]] * 2 - item.gap * (nodes.length - 1);
  const crossRoom = box[cross] - item[PADDING[cross]] * 2;

  // 容器随内容时，沿排列方向没有剩余空间可填，保持子元素现在的大小。
  const fills =
    item[SIZING[main]] === "hug" ? [] : nodes.filter((n) => n.node[SIZING[main]] === "fill");
  const taken = sum(nodes.filter((n) => !fills.includes(n)).map((n) => n.size[main]));
  for (const { size } of fills) size[main] = roundLength((mainRoom - taken) / fills.length);
  for (const { node, size } of nodes) {
    if (node[SIZING[cross]] === "fill") size[cross] = roundLength(crossRoom);
  }

  const free = mainRoom - sum(nodes.map((n) => n.size[main]));
  let at = item[PADDING[main]];
  let gap = item.gap;
  if (item.justifyContent === "center") at += free / 2;
  if (item.justifyContent === "end") at += free;
  if (item.justifyContent === "between" && nodes.length > 1) {
    gap += Math.max(0, free) / (nodes.length - 1);
  }
  const share = { start: 0, center: 0.5, end: 1 }[item.alignItems];
  return nodes.map(({ node, size }) => {
    const position = { x: 0, y: 0 };
    position[main] = round(at);
    position[cross] = round(item[PADDING[cross]] + (crossRoom - size[cross]) * share);
    at += size[main] + gap;
    return { node, size, position };
  });
}

/** 只留真正变了的字段；都没变返回 null。 */
function changes(item: Item, next: { x?: number; y?: number; width: number; height: number }) {
  const old: Partial<Record<string, unknown>> = { ...item };
  const entries = Object.entries(next).filter(([key, value]) => old[key] !== value);
  return entries.length > 0 ? (Object.fromEntries(entries) as Partial<typeof next>) : null;
}

/** 让每个自动布局里的位置和大小都对上所需的改动。 */
export function layoutOps(doc: DesignDocument): Move[] {
  const ops: Move[] = [];
  const visit = (item: Container, box: Box, sizes: Map<Item, Box>) => {
    const same = box.x === item.width && box.y === item.height;
    if (same && settled.has(item)) return;
    const before = ops.length;
    const boxes = new Map<DesignNode, Box>();
    if (isAutoLayout(item)) {
      for (const { node, size, position } of arrange(item, box, sizes)) {
        boxes.set(node, size);
        const patch = changes(node, { ...position, [LENGTH.x]: size.x, [LENGTH.y]: size.y });
        if (patch) ops.push({ type: "set", id: node.id, patch });
      }
    }
    for (const child of item.children) {
      let size = boxes.get(child);
      if (!size) {
        // 没参与排列的（隐藏的，或容器没开自动布局），自己随内容的大小也要写回。
        size = sizes.get(child) ?? ownSize(child);
        const patch = changes(child, { width: size.x, height: size.y });
        if (patch) ops.push({ type: "set", id: child.id, patch });
      }
      if (child.type === "frame") visit(child, size, sizes);
    }
    if (same && ops.length === before) settled.add(item);
  };
  for (const artboard of artboards(doc)) {
    const sizes = new Map<Item, Box>();
    const box = hug(artboard, sizes);
    const patch = changes(artboard, { width: box.x, height: box.y });
    if (patch) ops.push({ type: "setArtboard", id: artboard.id, patch });
    visit(artboard, box, sizes);
  }
  return ops;
}
