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
