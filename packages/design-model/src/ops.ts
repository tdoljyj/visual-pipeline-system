import { layoutOps } from "./layout.ts";
import type { Artboard, DesignDocument, DesignNode } from "./schema.ts";
import { artboards, contains, findArtboard, findNode } from "./tree.ts";

type Keys<T> = T extends unknown ? Exclude<keyof T, "id" | "type" | "children"> : never;
type ValueOf<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never;
/** 任一种元素的属性；元素没有的属性会被忽略，所以能对多选直接用。 */
export type NodePatch = { [K in Keys<DesignNode>]?: ValueOf<DesignNode, K> };
export type ArtboardPatch = Partial<Omit<Artboard, "id" | "children">>;

/** 对设计稿的一切改动。撤销、自动保存以及以后的版本差异和协作都以它为单位。 */
export type Op =
  | { type: "insert"; parentId: string; index: number; node: DesignNode }
  | { type: "remove"; id: string }
  | { type: "move"; id: string; parentId: string; index: number }
  | { type: "set"; id: string; patch: NodePatch }
  | { type: "insertArtboard"; pageId: string; index: number; artboard: Artboard }
  | { type: "removeArtboard"; id: string }
  | { type: "setArtboard"; id: string; patch: ArtboardPatch };

export interface Applied {
  doc: DesignDocument;
  /** 按顺序执行就回到原样。 */
  undo: Op[];
}

const missing = (id: string) => new Error(`设计稿里没有 ${id}`);

const mapArtboards = (
  doc: DesignDocument,
  change: (artboard: Artboard) => Artboard,
): DesignDocument => ({
  ...doc,
  pages: doc.pages.map((page) => {
    const next = page.artboards.map(change);
    return next.some((a, i) => a !== page.artboards[i]) ? { ...page, artboards: next } : page;
  }),
});

type Change = (children: DesignNode[]) => DesignNode[];

/** 换掉某个容器的 children，没碰到的分支保持同一个对象，界面只重画变了的部分。 */
function mapChildren<T extends { id: string; children: DesignNode[] }>(
  item: T,
  id: string,
  change: Change,
): T {
  if (item.id === id) return { ...item, children: change(item.children) };
  const children = item.children.map((child) =>
    child.type === "frame" ? mapChildren(child, id, change) : child,
  );
  return children.some((c, i) => c !== item.children[i]) ? { ...item, children } : item;
}

const inParent = (doc: DesignDocument, id: string, change: Change) =>
  mapArtboards(doc, (artboard) => mapChildren(artboard, id, change));

/** 只留目标本来就有的字段，并记下旧值。 */
function split(target: object, patch: object) {
  const entries = Object.entries(patch).filter(([key, v]) => key in target && v !== undefined);
  const old = target as Record<string, unknown>;
  return {
    next: Object.fromEntries(entries),
    before: Object.fromEntries(entries.map(([key]) => [key, old[key]])),
  };
}

function applyOne(doc: DesignDocument, op: Op): { doc: DesignDocument; undo: Op } {
  switch (op.type) {
    case "insert": {
      const next = inParent(doc, op.parentId, (c) => c.toSpliced(op.index, 0, op.node));
      if (next.pages.every((p, i) => p === doc.pages[i])) throw missing(op.parentId);
      return { doc: next, undo: { type: "remove", id: op.node.id } };
    }
    case "remove": {
      const place = findNode(doc, op.id);
      if (!place) throw missing(op.id);
      const { node, parent, index } = place;
      return {
        doc: inParent(doc, parent.id, (c) => c.toSpliced(index, 1)),
        undo: { type: "insert", parentId: parent.id, index, node },
      };
    }
    case "move": {
      const place = findNode(doc, op.id);
      if (!place) throw missing(op.id);
      if (contains(place.node, op.parentId)) throw new Error("不能移进自己里面");
      const removed = applyOne(doc, { type: "remove", id: op.id }).doc;
      const { parentId, index } = op;
      return {
        // index 按移走之后的位置算。
        doc: applyOne(removed, { type: "insert", parentId, index, node: place.node }).doc,
        undo: { type: "move", id: op.id, parentId: place.parent.id, index: place.index },
      };
    }
    case "set": {
      const place = findNode(doc, op.id);
      if (!place) throw missing(op.id);
      const { next, before } = split(place.node, op.patch);
      return {
        doc: inParent(doc, place.parent.id, (c) => c.with(place.index, { ...place.node, ...next })),
        undo: { type: "set", id: op.id, patch: before },
      };
    }
    case "insertArtboard": {
      if (!doc.pages.some((p) => p.id === op.pageId)) throw missing(op.pageId);
      return {
        doc: {
          ...doc,
          pages: doc.pages.map((p) =>
            p.id === op.pageId
              ? { ...p, artboards: p.artboards.toSpliced(op.index, 0, op.artboard) }
              : p,
          ),
        },
        undo: { type: "removeArtboard", id: op.artboard.id },
      };
    }
    case "removeArtboard": {
      const page = doc.pages.find((p) => p.artboards.some((a) => a.id === op.id));
      const index = page?.artboards.findIndex((a) => a.id === op.id) ?? -1;
      const artboard = page?.artboards[index];
      if (!page || !artboard) throw missing(op.id);
      return {
        doc: {
          ...doc,
          pages: doc.pages.map((p) =>
            p === page ? { ...p, artboards: p.artboards.toSpliced(index, 1) } : p,
          ),
        },
        undo: { type: "insertArtboard", pageId: page.id, index, artboard },
      };
    }
    case "setArtboard": {
      const target = findArtboard(doc, op.id);
      if (!target) throw missing(op.id);
      const { next, before } = split(target, op.patch);
      return {
        doc: mapArtboards(doc, (a) => (a === target ? { ...a, ...next } : a)),
        undo: { type: "setArtboard", id: op.id, patch: before },
      };
    }
  }
}

/** 执行改动，再把受影响的自动布局重新排好。 */
export function apply(doc: DesignDocument, ops: readonly Op[]): Applied {
  const undo: Op[] = [];
  let current = doc;
  const run = (list: readonly Op[]) => {
    for (const op of list) {
      const step = applyOne(current, op);
      current = step.doc;
      undo.push(step.undo);
    }
  };
  run(ops);
  run(layoutOps(current));
  undo.reverse();
  return { doc: current, undo };
}

/** 新画板放在最右边那块的旁边，顶边对齐。 */
export function nextArtboardPosition(doc: DesignDocument, gap = 80) {
  const all = artboards(doc);
  if (all.length === 0) return { x: 0, y: 0 };
  return {
    x: Math.max(...all.map((a) => a.x + a.width)) + gap,
    y: Math.min(...all.map((a) => a.y)),
  };
}
