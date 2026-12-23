import { artboards, findNode, type FrameNode } from "@whimview/design-model";
import { beforeEach, describe, expect, it } from "vitest";
import {
  align,
  createDocument,
  createNode,
  distribute,
  nudge,
  selectAll,
  setLayout,
  wrappable,
  wrapSelected,
} from "./actions.ts";
import { EditorStore } from "./store.ts";

let store: EditorStore;
const board = () => artboards(store.state.doc)[0]!;
const frameOf = (id: string) => findNode(store.state.doc, id)!.node as FrameNode;
const at = (id: string) => ({ x: frameOf(id).x, y: frameOf(id).y });

/** 在指定位置放一个 100×50 的容器。 */
function put(name: string, x: number, y: number, parent?: string) {
  const node = { ...createNode("frame", name), x, y, width: 100, height: 50 } as FrameNode;
  const siblings = parent ? frameOf(parent).children : board().children;
  const parentId = parent ?? board().id;
  store.change([{ type: "insert", parentId, index: siblings.length, node }]);
  return node.id;
}

beforeEach(() => {
  store = new EditorStore(createDocument({ page: "页面 1", artboard: "桌面" }));
});

describe("对齐和分布", () => {
  it("多选时互相对齐，单选时对齐画板", () => {
    const a = put("甲", 100, 100);
    const b = put("乙", 300, 400);
    store.select(a, b);
    align(store, "right");
    expect([at(a), at(b)]).toEqual([
      { x: 300, y: 100 },
      { x: 300, y: 400 },
    ]);
    store.select(a);
    align(store, "centerX");
    align(store, "bottom");
    expect(at(a)).toEqual({ x: (board().width - 100) / 2, y: board().height - 50 });
  });

  it("等距分布时首尾不动", () => {
    const a = put("甲", 0, 0);
    const c = put("丙", 500, 0);
    const b = put("乙", 120, 0);
    store.select(a, b, c);
    distribute(store, "x");
    expect([a, b, c].map((id) => at(id).x)).toEqual([0, 250, 500]);
  });

  it("全选同一个容器里没隐藏没锁定的", () => {
    const a = put("甲", 0, 0);
    const b = put("乙", 200, 0);
    const c = put("丙", 400, 0);
    store.change([{ type: "set", id: c, patch: { locked: true } }]);
    store.select();
    selectAll(store);
    expect(store.state.selection).toEqual([a, b]);
  });
});

describe("自动布局", () => {
  it("开启时沿用现在的顺序、间距和边距，画面不动；一次撤销就恢复", () => {
    const box = put("容器", 0, 0);
    store.change([{ type: "set", id: box, patch: { width: 400, height: 90 } }]);
    const right = put("右", 140, 20, box);
    const left = put("左", 20, 20, box);
    setLayout(store, frameOf(box), "row");
    expect(frameOf(box)).toMatchObject({ layout: "row", gap: 20, paddingX: 20, paddingY: 20 });
    expect(frameOf(box).children.map((n) => n.id)).toEqual([left, right]);
    expect([at(left), at(right)]).toEqual([
      { x: 20, y: 20 },
      { x: 140, y: 20 },
    ]);
    store.undo();
    expect(frameOf(box).layout).toBe("none");
    expect(frameOf(box).children.map((n) => n.id)).toEqual([right, left]);
  });

  it("方向键改先后顺序，另一个方向不起作用", () => {
    const box = put("容器", 0, 0);
    const a = put("甲", 0, 0, box);
    const b = put("乙", 110, 0, box);
    setLayout(store, frameOf(box), "row");
    store.select(a);
    nudge(store, 0, 1);
    expect(frameOf(box).children.map((n) => n.id)).toEqual([a, b]);
    nudge(store, 1, 0);
    expect(frameOf(box).children.map((n) => n.id)).toEqual([b, a]);
  });
});

describe("画板的自动布局", () => {
  it("开启时画面不动，随内容后跟着变高；关掉后停在现在的大小", () => {
    const a = put("甲", 20, 20);
    const b = put("乙", 20, 100);
    setLayout(store, board(), "column");
    expect(board()).toMatchObject({ layout: "column", gap: 30, paddingX: 20, paddingY: 20 });
    expect([at(a), at(b)]).toEqual([
      { x: 20, y: 20 },
      { x: 20, y: 100 },
    ]);
    store.change([{ type: "setArtboard", id: board().id, patch: { sizeY: "hug" } }]);
    expect(board().height).toBe(170);
    setLayout(store, board(), "none");
    expect(board()).toMatchObject({ layout: "none", sizeY: "fixed", height: 170 });
  });
});

describe("包成自动布局", () => {
  it("原地包起来，按现状推方向、间距和对齐；一次撤销就恢复", () => {
    const right = put("右", 340, 200);
    const left = put("左", 200, 200);
    const before = store.state.doc;
    store.select(right, left);
    wrapSelected(store, "容器");
    const [id] = store.state.selection;
    expect(board().children.map((n) => n.id)).toEqual([id]);
    expect(frameOf(id!)).toMatchObject({
      layout: "row",
      gap: 40,
      alignItems: "start",
      sizeX: "hug",
      sizeY: "hug",
      x: 200,
      y: 200,
      width: 240,
      height: 50,
    });
    expect(frameOf(id!).children.map((n) => n.id)).toEqual([left, right]);
    expect([at(left).x, at(right).x]).toEqual([0, 140]);
    store.undo();
    expect(store.state.doc).toEqual(before);
  });

  it("上下排的包成竖排，居中的保持居中", () => {
    const a = put("甲", 100, 100);
    const b = put("乙", 75, 170);
    store.change([{ type: "set", id: b, patch: { width: 150 } }]);
    store.select(a, b);
    wrapSelected(store, "容器");
    expect(frameOf(store.state.selection[0]!)).toMatchObject({
      layout: "column",
      gap: 20,
      alignItems: "center",
      width: 150,
      height: 120,
    });
    expect(at(a)).toEqual({ x: 25, y: 0 });
  });

  it("在自动布局里包，占原来第一个的位置，填满的继续填满", () => {
    const box = put("外", 0, 0);
    store.change([
      { type: "set", id: box, patch: { width: 400, height: 400, layout: "column", gap: 10 } },
    ]);
    const ids = ["一", "二", "三"].map((name) => put(name, 0, 0, box));
    store.change(ids.map((id) => ({ type: "set", id, patch: { sizeX: "fill" } })));
    store.select(ids[1]!, ids[2]!);
    wrapSelected(store, "容器");
    const [id] = store.state.selection;
    expect(frameOf(box).children.map((n) => n.id)).toEqual([ids[0], id]);
    expect(frameOf(id!)).toMatchObject({ layout: "column", gap: 10, sizeX: "fill", width: 400 });
    expect(frameOf(ids[1]!).width).toBe(400);
  });

  it("不在同一个容器里的不包", () => {
    const box = put("外", 0, 0);
    const inner = put("里", 10, 10, box);
    const other = put("旁", 300, 0);
    store.select(inner, other);
    const before = store.state.doc;
    expect(wrappable(before, store.state.selection)).toEqual([]);
    wrapSelected(store, "容器");
    expect(store.state.doc).toBe(before);
  });
});
