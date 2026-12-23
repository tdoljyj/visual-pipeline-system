import {
  type Artboard,
  artboards,
  cloneNode,
  type Container,
  containerAt,
  type Device,
  type DesignDocument,
  type DesignNode,
  findArtboard,
  findNode,
  type FrameNode,
  isAutoLayout,
  nextArtboardPosition,
  NO_LAYOUT,
  type NodeType,
  type Op,
  type Place,
  type Point,
  SCHEMA_VERSION,
} from "@whimview/design-model";
import type { EditorStore } from "./store.ts";
import { type Box, type Size, toWorld, union } from "./view.ts";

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
    sizeX: "fixed" as const,
    sizeY: "fixed" as const,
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
      return {
        ...base,
        ...NO_LAYOUT,
        type,
        fill: "#f4f4f5",
        children: [],
      };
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
    ...NO_LAYOUT,
    fill: "#ffffff",
    children: [],
  };
}

export function createDocument(names: { page: string; artboard: string }): DesignDocument {
  return {
    schemaVersion: SCHEMA_VERSION,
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
  const [place, other] = places;
  // 自动布局里的位置是排出来的，方向键改的是先后顺序。
  if (place && !other && isAutoLayout(place.parent)) {
    const along = place.parent.layout === "row" ? dx : dy;
    if (along !== 0) arrange(store, along > 0 ? 1 : -1);
    return;
  }
  const free = places.filter((p) => !isAutoLayout(p.parent));
  if (free.length === 0) return;
  store.change(
    free.map(({ node }) => ({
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

export const boxOfPlace = ({ node, origin }: Place): Box => ({
  ...origin,
  width: node.width,
  height: node.height,
});

const usable = (node: DesignNode) => !node.hidden && !node.locked;

/** 选框碰到的元素：只看各画板最外层、没隐藏没锁定的，露在画板外的部分不算。 */
export function nodesTouching(doc: DesignDocument, box: Box): string[] {
  return artboards(doc).flatMap((artboard) => {
    const left = Math.max(box.x, artboard.x) - artboard.x;
    const top = Math.max(box.y, artboard.y) - artboard.y;
    const right = Math.min(box.x + box.width, artboard.x + artboard.width) - artboard.x;
    const bottom = Math.min(box.y + box.height, artboard.y + artboard.height) - artboard.y;
    if (right <= left || bottom <= top) return [];
    return artboard.children
      .filter(
        (n) =>
          usable(n) && n.x < right && n.x + n.width > left && n.y < bottom && n.y + n.height > top,
      )
      .map((n) => n.id);
  });
}

/** 全选：和选中元素同一个容器里的；没选元素就选画板里的。 */
export function selectAll(store: EditorStore) {
  const { doc, selection } = store.state;
  const [first] = selection;
  const parent =
    first === undefined
      ? artboards(doc)[0]
      : (findNode(doc, first)?.parent ?? findArtboard(doc, first));
  const ids = parent?.children.filter(usable).map((n) => n.id) ?? [];
  if (ids.length > 0) store.select(...ids);
}

/** 能手动摆位置的选中元素。 */
const placeable = (store: EditorStore) => editable(store).filter((p) => !isAutoLayout(p.parent));

const ALIGNMENTS = {
  left: ["x", 0],
  centerX: ["x", 0.5],
  right: ["x", 1],
  top: ["y", 0],
  centerY: ["y", 0.5],
  bottom: ["y", 1],
} as const;
export type Alignment = keyof typeof ALIGNMENTS;

/** 多选时互相对齐，单选时对齐所在的容器。 */
export function align(store: EditorStore, how: Alignment) {
  const places = placeable(store);
  const [first, second] = places;
  if (!first) return;
  const within = second
    ? union(places.map(boxOfPlace))
    : {
        x: first.origin.x - first.node.x,
        y: first.origin.y - first.node.y,
        width: first.parent.width,
        height: first.parent.height,
      };
  if (!within) return;
  const [axis, share] = ALIGNMENTS[how];
  const size = axis === "x" ? "width" : "height";
  store.change(
    places.map(({ node, origin }) => {
      const to = within[axis] + (within[size] - node[size]) * share;
      return { type: "set", id: node.id, patch: { [axis]: node[axis] + to - origin[axis] } };
    }),
  );
}

/** 首尾两个不动，中间的间距相等。 */
export function distribute(store: EditorStore, axis: "x" | "y") {
  const size = axis === "x" ? "width" : "height";
  const places = placeable(store).sort((a, b) => a.origin[axis] - b.origin[axis]);
  const first = places[0];
  const last = places.at(-1);
  if (!first || !last || places.length < 3) return;
  const used = places.reduce((sum, p) => sum + p.node[size], 0);
  const span = last.origin[axis] + last.node[size] - first.origin[axis];
  const gap = (span - used) / (places.length - 1);
  let at = first.origin[axis];
  store.change(
    places.map(({ node, origin }) => {
      const patch = { [axis]: node[axis] + at - origin[axis] };
      at += node[size] + gap;
      return { type: "set", id: node.id, patch };
    }),
  );
}

type LayoutPatch = Partial<
  Pick<Container, "layout" | "gap" | "paddingX" | "paddingY"> & { sizeX: "fixed"; sizeY: "fixed" }
>;

/** 换排列方向。刚开启时按现在的样子推出顺序、间距和内边距，尽量不让画面跳动。 */
export function setLayout(store: EditorStore, item: Container, layout: Container["layout"]) {
  const { id, children } = item;
  const set = (patch: LayoutPatch): Op =>
    "device" in item ? { type: "setArtboard", id, patch } : { type: "set", id, patch };
  if (layout === "none") {
    // 没有自动布局就没有“随内容”，停在现在的大小。
    const sizes: LayoutPatch = {
      ...(item.sizeX === "hug" && { sizeX: "fixed" }),
      ...(item.sizeY === "hug" && { sizeY: "fixed" }),
    };
    store.change([set({ layout, ...sizes })]);
    return;
  }
  if (isAutoLayout(item)) {
    store.change([set({ layout })]);
    return;
  }
  const [axis, size] = layout === "row" ? (["x", "width"] as const) : (["y", "height"] as const);
  const shown = children
    .filter((n) => !n.hidden)
    .sort((a, b) => a[axis] + a[size] / 2 - (b[axis] + b[size] / 2));
  const box = union(shown);
  const used = shown.reduce((sum, n) => sum + n[size], 0);
  const spacing = (value: number) => Math.max(0, Math.round(value));
  const patch = box
    ? {
        layout,
        gap: shown.length > 1 ? spacing((box[size] - used) / (shown.length - 1)) : 8,
        paddingX: spacing(box.x),
        paddingY: spacing(box.y),
      }
    : { layout, gap: 8, paddingX: 16, paddingY: 16 };
  store.change([
    set(patch),
    ...shown.map((n, index): Op => ({ type: "move", id: n.id, parentId: id, index })),
  ]);
}

/** 子元素在垂直于排列的方向上更像靠哪边，挑挪动最少的。 */
function guessAlign(nodes: readonly DesignNode[], box: Box, row: boolean): FrameNode["alignItems"] {
  const [axis, size] = row ? (["y", "height"] as const) : (["x", "width"] as const);
  const moved = (share: number) =>
    nodes.reduce(
      (sum, n) => sum + Math.abs(n[axis] - box[axis] - (box[size] - n[size]) * share),
      0,
    );
  const costs = { start: moved(0), center: moved(0.5), end: moved(1) };
  if (costs.start <= costs.center && costs.start <= costs.end) return "start";
  return costs.center <= costs.end ? "center" : "end";
}

/** 能不能把选中的包成自动布局：要在同一个容器里，锁定和隐藏的不算。 */
export function wrappable(doc: DesignDocument, selection: readonly string[]): Place[] {
  const places = selectedPlaces(doc, selection).filter((p) => !p.locked && !p.hidden);
  return places.every((p) => p.parent.id === places[0]?.parent.id) ? places : [];
}

/** 把选中的元素原地包进一个随内容大小的自动布局容器，方向、间距和对齐按现在的样子推。 */
export function wrapSelected(store: EditorStore, name: string) {
  const places = wrappable(store.state.doc, store.state.selection);
  const [first] = places;
  const last = places.at(-1);
  const nodes = places.map((p) => p.node);
  const box = union(nodes);
  if (!first || !last || !box) return;
  const { parent } = first;
  const placed = isAutoLayout(parent);

  // 哪个方向上空隙多（重叠少），就是沿哪个方向排的。
  const spare = (size: "width" | "height") =>
    box[size] - nodes.reduce((sum, n) => sum + n[size], 0);
  const row =
    placed && nodes.length === 1 ? parent.layout === "row" : spare("width") >= spare("height");
  const [axis, size] = row ? (["x", "width"] as const) : (["y", "height"] as const);
  const sorted = nodes.toSorted((a, b) => a[axis] + a[size] / 2 - (b[axis] + b[size] / 2));
  // 原来都填满上级的，包起来以后由新容器接着填满。
  const sizing = (field: "sizeX" | "sizeY") =>
    placed && nodes.every((n) => n[field] === "fill") ? "fill" : "hug";

  const frame: DesignNode = {
    ...(createNode("frame", name) as FrameNode),
    ...box,
    fill: null,
    layout: row ? "row" : "column",
    gap: nodes.length > 1 ? Math.max(0, Math.round(spare(size) / (nodes.length - 1))) : 8,
    alignItems: guessAlign(nodes, box, row),
    sizeX: sizing("sizeX"),
    sizeY: sizing("sizeY"),
  };
  store.change([
    // 自动布局里顺序就是位置，放在第一个那里；其他的放在最上面那个的层次。
    {
      type: "insert",
      parentId: parent.id,
      index: placed ? first.index : last.index + 1,
      node: frame,
    },
    ...sorted.map((n, index): Op => ({ type: "move", id: n.id, parentId: frame.id, index })),
  ]);
  store.select(frame.id);
}

interface Target {
  container: Container;
  origin: Point;
}

/** 新元素放进容器的第几个：自动布局看指针在谁前面，其他的放在最上层。 */
export function dropIndex(
  { container, origin }: Target,
  pointer: Point,
  moving: readonly string[] = [],
): number {
  const rest = container.children.filter((n) => !moving.includes(n.id));
  if (!isAutoLayout(container)) return rest.length;
  const [axis, size] =
    container.layout === "row" ? (["x", "width"] as const) : (["y", "height"] as const);
  const before = rest.findIndex(
    (n) => !n.hidden && pointer[axis] < origin[axis] + n[axis] + n[size] / 2,
  );
  return before < 0 ? rest.length : before;
}

/**
 * 拖到指针这里会放进哪个容器。在自动布局里拖是调整顺序，
 * 不会掉进旁边的容器；enter 为真才进去。
 */
export function dropTarget(
  doc: DesignDocument,
  places: readonly Place[],
  pointer: Point,
  enter = false,
): Target | undefined {
  const [first] = places;
  if (!enter && first && isAutoLayout(first.parent)) {
    const { node, origin: at, parent } = first;
    const origin = { x: at.x - node.x, y: at.y - node.y };
    const inside =
      pointer.x >= origin.x &&
      pointer.y >= origin.y &&
      pointer.x <= origin.x + parent.width &&
      pointer.y <= origin.y + parent.height;
    if (inside && places.every((p) => p.parent.id === parent.id)) {
      return { container: parent, origin };
    }
  }
  return containerAt(
    doc,
    pointer,
    places.map((p) => p.node.id),
  );
}

/**
 * 从拖动起点算起移动了 delta 之后的改动。指针进了别的容器就换到那个容器里，
 * 离开画板时留在原来的容器。
 */
export function moveOps(
  places: readonly Place[],
  delta: Point,
  pointer: Point,
  target: Target | undefined,
): Op[] {
  const ids = places.map((p) => p.node.id);
  if (target && isAutoLayout(target.container)) {
    const { container } = target;
    const order = container.children.map((n) => n.id);
    const anchor = order.filter((id) => !ids.includes(id))[dropIndex(target, pointer, ids)];
    return ids.map((id): Op => {
      const from = order.indexOf(id);
      if (from >= 0) order.splice(from, 1);
      const index = anchor === undefined ? order.length : order.indexOf(anchor);
      order.splice(index, 0, id);
      return { type: "move", id, parentId: container.id, index };
    });
  }
  let index = target?.container.children.length ?? 0;
  return places.flatMap((place): Op[] => {
    const { node, parent, origin } = place;
    if (!target || target.container.id === parent.id) {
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
