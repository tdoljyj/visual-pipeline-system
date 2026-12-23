import {
  type Artboard,
  artboards,
  cloneNode,
  contains,
  containerAt,
  type Device,
  type DesignDocument,
  type DesignNode,
  findArtboard,
  findNode,
  nextArtboardPosition,
  type NodeType,
  type Op,
  type Place,
  type Point,
} from "@whimview/design-model";
import type { EditorStore } from "./store.ts";
import { type Size, toWorld } from "./view.ts";

export const newId = (): string => crypto.randomUUID();

export const PRESETS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1194 },
  mobile: { width: 390, height: 844 },
} as const satisfies Partial<Record<Device, Size>>;
export type Preset = keyof typeof PRESETS;

const INK = "#18181b";

export const DEFAULT_SIZE: Record<NodeType, Size> = {
  frame: { width: 320, height: 200 },
  text: { width: 200, height: 24 },
  button: { width: 120, height: 40 },
  input: { width: 280, height: 40 },
  image: { width: 240, height: 160 },
  icon: { width: 24, height: 24 },
};

/** 新元素的默认样子；name 同时用作按钮和文字的初始内容。 */
export function createNode(type: NodeType, name: string): DesignNode {
  const base = {
    id: newId(),
    name,
    x: 0,
    y: 0,
    ...DEFAULT_SIZE[type],
    hidden: false,
    locked: false,
    opacity: 1,
    fill: null,
    stroke: null,
    strokeWidth: 1,
    radius: 0,
  };
  const typography = { text: name, color: INK, fontSize: 16, fontWeight: 400 } as const;
  switch (type) {
    case "frame":
      return { ...base, type, fill: "#f4f4f5", children: [] };
    case "text":
      return { ...base, ...typography, type, align: "left" };
    case "button":
      return {
        ...base,
        ...typography,
        type,
        fill: INK,
        color: "#ffffff",
        radius: 8,
        align: "center",
      };
    case "input":
      return {
        ...base,
        ...typography,
        type,
        fill: "#ffffff",
        stroke: "#d4d4d8",
        color: "#71717a",
        radius: 8,
        align: "left",
      };
    case "image":
      return { ...base, type, fill: "#e4e4e7", src: "", alt: "" };
    case "icon":
      return { ...base, type, icon: "star", color: INK };
  }
}

export function createArtboard(preset: Preset, name: string, at: Point): Artboard {
  return {
    id: newId(),
    name,
    device: preset,
    ...at,
    ...PRESETS[preset],
    fill: "#ffffff",
    children: [],
  };
}

export function createDocument(names: { page: string; artboard: string }): DesignDocument {
  return {
    schemaVersion: 1,
    pages: [
      {
        id: newId(),
        name: names.page,
        artboards: [createArtboard("desktop", names.artboard, { x: 0, y: 0 })],
      },
    ],
  };
}

/** 选中的元素，按图层从下到上；上级也选中的不重复算。 */
export function selectedPlaces(doc: DesignDocument, selection: readonly string[]): Place[] {
  const picked = new Set(selection);
  const found: Place[] = [];
  const walk = (nodes: readonly DesignNode[]) => {
    for (const node of nodes) {
      if (picked.has(node.id)) {
        const place = findNode(doc, node.id);
        if (place) found.push(place);
      } else if (node.type === "frame") walk(node.children);
    }
  };
  for (const artboard of artboards(doc)) walk(artboard.children);
  return found;
}

const editable = (store: EditorStore) =>
  selectedPlaces(store.state.doc, store.state.selection).filter((p) => !p.locked);

export function removeSelected(store: EditorStore) {
  const { doc, selection } = store.state;
  const [first] = selection;
  if (first !== undefined && findArtboard(doc, first)) {
    store.change([{ type: "removeArtboard", id: first }]);
    return;
  }
  const places = editable(store);
  if (places.length > 0) store.change(places.map((p) => ({ type: "remove", id: p.node.id })));
}

const OFFSET = 20;

function insertAll(store: EditorStore, items: { parentId: string; node: DesignNode }[]) {
  if (items.length === 0) return;
  const added = new Map<string, number>();
  const ops = items.map(({ parentId, node }): Op => {
    const parent =
      findArtboard(store.state.doc, parentId) ?? findNode(store.state.doc, parentId)?.node;
    const count = parent && "children" in parent ? parent.children.length : 0;
    const index = count + (added.get(parentId) ?? 0);
    added.set(parentId, (added.get(parentId) ?? 0) + 1);
    return { type: "insert", parentId, index, node };
  });
  store.change(ops);
  store.select(...items.map((i) => i.node.id));
}

const shifted = (node: DesignNode, by: number): DesignNode => ({
  ...cloneNode(node, newId),
  x: node.x + by,
  y: node.y + by,
});

export function duplicateSelected(store: EditorStore) {
  const { doc, selection } = store.state;
  const artboard = selection[0] === undefined ? undefined : findArtboard(doc, selection[0]);
  if (artboard) {
    insertArtboard(store, {
      ...artboard,
      id: newId(),
      ...nextArtboardPosition(doc),
      children: artboard.children.map((n) => cloneNode(n, newId)),
    });
    return;
  }
  insertAll(
    store,
    editable(store).map((p) => ({ parentId: p.parent.id, node: shifted(p.node, OFFSET) })),
  );
}

export function copySelected(store: EditorStore) {
  const nodes = selectedPlaces(store.state.doc, store.state.selection).map((p) => p.node);
  if (nodes.length > 0) store.clipboard = { nodes, pasted: 0 };
}

/** 贴进选中的容器或画板；选中的是普通元素就贴在它旁边。 */
export function paste(store: EditorStore) {
  const { doc, selection } = store.state;
  const { nodes } = store.clipboard;
  const [first] = selection;
  const place = first === undefined ? undefined : findNode(doc, first);
  const own = nodes.some((n) => n.id === first);
  const parent =
    place?.node.type === "frame" && !place.locked && !own
      ? place.node
      : (place?.parent ??
        (first === undefined ? undefined : findArtboard(doc, first)) ??
        artboards(doc)[0]);
  if (!parent || nodes.length === 0) return;
  const pasted = ++store.clipboard.pasted;
  insertAll(
    store,
    nodes.map((node) => ({ parentId: parent.id, node: shifted(node, OFFSET * pasted) })),
  );
}

export function nudge(store: EditorStore, dx: number, dy: number) {
  const { doc, selection } = store.state;
  const artboard = selection[0] === undefined ? undefined : findArtboard(doc, selection[0]);
  if (artboard) {
    const patch = { x: artboard.x + dx, y: artboard.y + dy };
    store.change([{ type: "setArtboard", id: artboard.id, patch }]);
    return;
  }
  const places = editable(store);
  if (places.length === 0) return;
  store.change(
    places.map(({ node }) => ({
      type: "set",
      id: node.id,
      patch: { x: node.x + dx, y: node.y + dy },
    })),
  );
}

/** 在同一个容器里上移或下移一层；只对单选有效。 */
export function arrange(store: EditorStore, by: 1 | -1) {
  const [place, other] = editable(store);
  if (!place || other) return;
  const index = place.index + by;
  if (index < 0 || index >= place.parent.children.length) return;
  store.change([{ type: "move", id: place.node.id, parentId: place.parent.id, index }]);
}

function insertArtboard(store: EditorStore, artboard: Artboard) {
  const page = store.state.doc.pages[0];
  if (!page) return;
  store.change([
    { type: "insertArtboard", pageId: page.id, index: page.artboards.length, artboard },
  ]);
  store.select(artboard.id);
  store.fit([artboard.id]);
}

export function addArtboard(store: EditorStore, preset: Preset, name: string) {
  insertArtboard(store, createArtboard(preset, name, nextArtboardPosition(store.state.doc)));
}

/** 不用鼠标也能加元素：放在选中的容器或画板正中，没选就放在看得见的画板里。 */
export function addAtCenter(store: EditorStore, type: NodeType, name: string) {
  const { doc, selection, view, size } = store.state;
  const [first] = selection;
  const place = first === undefined ? undefined : findNode(doc, first);
  const parent =
    place?.node.type === "frame" && !place.locked
      ? place.node
      : (place?.artboard ??
        (first === undefined ? undefined : findArtboard(doc, first)) ??
        containerAt(doc, toWorld(view, { x: size.width / 2, y: size.height / 2 }))?.container ??
        artboards(doc)[0]);
  if (!parent) return;
  const node = createNode(type, name);
  node.x = Math.round((parent.width - node.width) / 2);
  node.y = Math.round((parent.height - node.height) / 2);
  insertAll(store, [{ parentId: parent.id, node }]);
  store.set({ tool: "select" });
}

/**
 * 从拖动起点算起移动了 delta 之后的改动。指针进了别的容器就换到那个容器里，
 * 离开画板时留在原来的容器。
 */
export function moveOps(
  doc: DesignDocument,
  places: readonly Place[],
  delta: Point,
  pointer: Point,
): Op[] {
  const ids = places.map((p) => p.node.id);
  const target = containerAt(doc, pointer, ids);
  let index = target?.container.children.length ?? 0;
  return places.flatMap((place): Op[] => {
    const { node, parent, origin } = place;
    if (!target || target.container.id === parent.id || contains(node, target.container.id)) {
      const patch = { x: node.x + delta.x, y: node.y + delta.y };
      return [{ type: "set", id: node.id, patch }];
    }
    const patch = {
      x: origin.x + delta.x - target.origin.x,
      y: origin.y + delta.y - target.origin.y,
    };
    return [
      { type: "move", id: node.id, parentId: target.container.id, index: index++ },
      { type: "set", id: node.id, patch },
    ];
  });
}
