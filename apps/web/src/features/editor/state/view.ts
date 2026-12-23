import type { Point } from "@whimview/design-model";

export interface Size {
  width: number;
  height: number;
}
export interface Box extends Point, Size {}

/** 画布的平移和缩放：屏幕位置 = 画布位置 × scale + (x, y)。 */
export interface View extends Point {
  scale: number;
}

const SCALE_MIN = 0.02;
const SCALE_MAX = 16;
/** 适应画布时四周留的空，放得下画板标题和底部工具条。 */
const MARGIN = 72;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const toWorld = (view: View, p: Point): Point => ({
  x: (p.x - view.x) / view.scale,
  y: (p.y - view.y) / view.scale,
});

export const toScreen = (view: View, box: Box): Box => ({
  x: box.x * view.scale + view.x,
  y: box.y * view.scale + view.y,
  width: box.width * view.scale,
  height: box.height * view.scale,
});

/** 缩放时光标下的那一点不动。 */
export function zoomAt(view: View, at: Point, factor: number): View {
  const scale = clamp(view.scale * factor, SCALE_MIN, SCALE_MAX);
  const p = toWorld(view, at);
  return { scale, x: at.x - p.x * scale, y: at.y - p.y * scale };
}

/** 把这些框放进视口正中，放得下就不放大。 */
export function fit(boxes: readonly Box[], size: Size): View {
  if (boxes.length === 0) return { x: size.width / 2, y: size.height / 2, scale: 1 };
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - left;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - top;
  const room = (length: number) => Math.max(length - MARGIN * 2, length / 2);
  const scale = clamp(
    Math.min(1, room(size.width) / width, room(size.height) / height),
    SCALE_MIN,
    SCALE_MAX,
  );
  return {
    scale,
    x: (size.width - width * scale) / 2 - left * scale,
    y: (size.height - height * scale) / 2 - top * scale,
  };
}

/** 由方位字母组成，比如 nw 是左上角。 */
export const HANDLES = ["n", "s", "w", "e", "nw", "ne", "sw", "se"] as const;
export type Handle = (typeof HANDLES)[number];

/** 把几个框都包进去的最小的框。 */
export function union(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

export function resize(box: Box, handle: Handle, delta: Point, keepRatio: boolean): Box {
  const west = handle.includes("w");
  const north = handle.includes("n");
  const horizontal = west || handle.includes("e");
  const vertical = north || handle.includes("s");
  let width = Math.max(1, box.width + (horizontal ? (west ? -delta.x : delta.x) : 0));
  let height = Math.max(1, box.height + (vertical ? (north ? -delta.y : delta.y) : 0));
  if (keepRatio) {
    const byWidth = width / box.width;
    const byHeight = height / box.height;
    const ratio =
      horizontal && vertical ? Math.max(byWidth, byHeight) : horizontal ? byWidth : byHeight;
    width = Math.max(1, Math.round(box.width * ratio));
    height = Math.max(1, Math.round(box.height * ratio));
  }
  return {
    // 拖左边或上边时，对面那条边不动。
    x: west ? box.x + box.width - width : box.x,
    y: north ? box.y + box.height - height : box.y,
    width,
    height,
  };
}
