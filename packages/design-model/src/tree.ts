import type { Artboard, DesignDocument, DesignNode, FrameNode } from "./schema.ts";

/** 能装元素的东西。 */
export type Container = Artboard | FrameNode;

export interface Point {
  x: number;
  y: number;
}

export interface Place {
  node: DesignNode;
  parent: Container;
  index: number;
  artboard: Artboard;
  /** 元素左上角在画布上的位置。 */
  origin: Point;
  /** 自己或任何一层上级被锁。 */
  locked: boolean;
  hidden: boolean;
}

export const artboards = (doc: DesignDocument): Artboard[] => doc.pages.flatMap((p) => p.artboards);

export const childrenOf = (node: DesignNode): DesignNode[] =>
  node.type === "frame" ? node.children : [];

export const findArtboard = (doc: DesignDocument, id: string): Artboard | undefined =>
  artboards(doc).find((a) => a.id === id);

export function findNode(doc: DesignDocument, id: string): Place | undefined {
  for (const artboard of artboards(doc)) {
    const search = (
      parent: Container,
      at: Point,
      locked: boolean,
      hidden: boolean,
    ): Place | undefined => {
      for (const [index, node] of parent.children.entries()) {
        const place: Place = {
          node,
          parent,
          index,
          artboard,
          origin: { x: at.x + node.x, y: at.y + node.y },
          locked: locked || node.locked,
          hidden: hidden || node.hidden,
        };
        if (node.id === id) return place;
        if (node.type !== "frame") continue;
        const inside = search(node, place.origin, place.locked, place.hidden);
        if (inside) return inside;
      }
      return undefined;
    };
    const found = search(artboard, artboard, false, false);
    if (found) return found;
  }
  return undefined;
}

export const contains = (node: DesignNode, id: string): boolean =>
  node.id === id || childrenOf(node).some((child) => contains(child, id));

const within = (p: Point, at: Point, size: { width: number; height: number }) =>
  p.x >= at.x && p.y >= at.y && p.x < at.x + size.width && p.y < at.y + size.height;

/** 画布上这一点最里层的容器；except 里的元素正被拖着，不能当自己的容器。 */
export function containerAt(
  doc: DesignDocument,
  point: Point,
  except: readonly string[] = [],
): { container: Container; origin: Point } | undefined {
  const artboard = artboards(doc).findLast((a) => within(point, a, a));
  if (!artboard) return undefined;
  const descend = (container: Container, at: Point): { container: Container; origin: Point } => {
    const inner = container.children.findLast(
      (n): n is FrameNode =>
        n.type === "frame" &&
        !n.hidden &&
        !n.locked &&
        !except.includes(n.id) &&
        within(point, { x: at.x + n.x, y: at.y + n.y }, n),
    );
    return inner
      ? descend(inner, { x: at.x + inner.x, y: at.y + inner.y })
      : { container, origin: at };
  };
  return descend(artboard, { x: artboard.x, y: artboard.y });
}

/** 复制元素，里外都换新编号。 */
export function cloneNode(node: DesignNode, newId: () => string): DesignNode {
  const id = newId();
  return node.type === "frame"
    ? { ...node, id, children: node.children.map((child) => cloneNode(child, newId)) }
    : { ...node, id };
}
