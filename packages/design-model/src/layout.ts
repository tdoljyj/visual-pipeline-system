import { type DesignDocument, type DesignNode, type FrameNode, LENGTH_MAX } from "./schema.ts";
import { artboards } from "./tree.ts";

/** 子元素的位置由它来排，手动改 x、y 不起作用。 */
export const isAutoLayout = (item: object): item is FrameNode =>
  "layout" in item && item.layout !== "none";

const round = (value: number) =>
  Math.round(Math.min(LENGTH_MAX, Math.max(-LENGTH_MAX, value)) * 100) / 100;

/** 按方向、间距、内边距和对齐排出子元素的位置；隐藏的不占地方。 */
function positions(frame: FrameNode): { node: DesignNode; x: number; y: number }[] {
  const row = frame.layout === "row";
  const [size, cross] = row ? (["width", "height"] as const) : (["height", "width"] as const);
  const [padding, crossPadding] = row
    ? [frame.paddingX, frame.paddingY]
    : [frame.paddingY, frame.paddingX];
  const nodes = frame.children.filter((c) => !c.hidden);
  const used = nodes.reduce((sum, n) => sum + n[size], 0) + frame.gap * (nodes.length - 1);
  const free = frame[size] - padding * 2 - used;
  let at = padding;
  let gap = frame.gap;
  if (frame.justifyContent === "center") at += free / 2;
  if (frame.justifyContent === "end") at += free;
  if (frame.justifyContent === "between" && nodes.length > 1) {
    gap += Math.max(0, free) / (nodes.length - 1);
  }
  return nodes.map((node) => {
    const room = frame[cross] - crossPadding * 2 - node[cross];
    const share = { start: 0, center: 0.5, end: 1 }[frame.alignItems];
    const main = round(at);
    const other = round(crossPadding + room * share);
    at += node[size] + gap;
    return row ? { node, x: main, y: other } : { node, x: other, y: main };
  });
}

interface Move {
  type: "set";
  id: string;
  patch: { x: number; y: number };
}

/** 已经排好的容器。改动总是换新对象，所以没变的不用再算。 */
const settled = new WeakSet<object>();

/** 让每个自动布局容器里的位置都对上所需的改动。 */
export function layoutOps(doc: DesignDocument): Move[] {
  const ops: Move[] = [];
  const visit = (item: { children: DesignNode[] }) => {
    if (settled.has(item)) return;
    const before = ops.length;
    if (isAutoLayout(item)) {
      for (const { node, x, y } of positions(item)) {
        if (node.x !== x || node.y !== y) ops.push({ type: "set", id: node.id, patch: { x, y } });
      }
    }
    for (const child of item.children) if (child.type === "frame") visit(child);
    if (ops.length === before) settled.add(item);
  };
  artboards(doc).forEach(visit);
  return ops;
}
