import type { Container, Point } from "@whimview/design-model";
import type { Box } from "../state/view.ts";

type Axis = "x" | "y";

/** 参考线：竖线的 at 是 x，横线的 at 是 y；都是画布坐标。 */
export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

/** 一个框在某个方向上的三条线：起边、正中、末边。 */
export type Line = 0 | 0.5 | 1;
export type Lines = Record<Axis, readonly Line[]>;
export const ALL_LINES: Lines = { x: [0, 0.5, 1], y: [0, 0.5, 1] };

const SIZE = { x: "width", y: "height" } as const;
const ACROSS = { x: "y", y: "x" } as const;
const lineAt = (box: Box, axis: Axis, line: Line) => box[axis] + box[SIZE[axis]] * line;

/** 正中只和正中对，边只和边对。 */
const comparable = (a: Line, b: Line) => (a === 0.5) === (b === 0.5);

/** 可以对齐的框：所在的容器，和里面看得见、没在动的元素。 */
export function snapTargets(
  container: Container,
  origin: Point,
  moving: readonly string[] = [],
): Box[] {
  const { width, height } = container;
  return [
    { ...origin, width, height },
    ...container.children
      .filter((n) => !n.hidden && !moving.includes(n.id))
      .map((n) => ({
        x: origin.x + n.x,
        y: origin.y + n.y,
        width: n.width,
        height: n.height,
      })),
  ];
}

/** 再挪多少就能和最近的线对齐；range 以内没有线就不挪。 */
export function snapDelta(box: Box, lines: Lines, targets: readonly Box[], range: number): Point {
  const nearest = (axis: Axis) => {
    let best: number | undefined;
    for (const target of targets) {
      for (const own of lines[axis]) {
        for (const other of ALL_LINES[axis]) {
          if (!comparable(own, other)) continue;
          const d = lineAt(target, axis, other) - lineAt(box, axis, own);
          if (Math.abs(d) <= range && Math.abs(d) < Math.abs(best ?? Infinity)) best = d;
        }
      }
    }
    return best ?? 0;
  };
  return { x: nearest("x"), y: nearest("y") };
}

/** 已经对齐的线，同一条线合成一段。 */
export function guidesFor(box: Box, lines: Lines, targets: readonly Box[]): Guide[] {
  const guides: Guide[] = [];
  for (const axis of ["x", "y"] as const) {
    const across = ACROSS[axis];
    for (const own of lines[axis]) {
      const at = lineAt(box, axis, own);
      const aligned = targets.filter((target) =>
        ALL_LINES[axis].some(
          (other) => comparable(own, other) && Math.abs(lineAt(target, axis, other) - at) < 0.01,
        ),
      );
      if (aligned.length === 0) continue;
      const boxes = [box, ...aligned];
      guides.push({
        axis,
        at,
        from: Math.min(...boxes.map((b) => b[across])),
        to: Math.max(...boxes.map((b) => b[across] + b[SIZE[across]])),
      });
    }
  }
  return guides;
}
