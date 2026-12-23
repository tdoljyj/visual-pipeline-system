import { artboards, findNode, type FrameNode } from "@whimview/design-model";
import { beforeEach, describe, expect, it } from "vitest";
import { createDocument, createNode } from "../state/actions.ts";
import { EditorStore } from "../state/store.ts";
import {
  create,
  type Gesture,
  marquee,
  type Modifiers,
  moveNodes,
  resizeSelected,
} from "./gestures.ts";

const keys = (patch: Partial<Modifiers> = {}): Modifiers => ({
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  ...patch,
});

let store: EditorStore;
const board = () => artboards(store.state.doc)[0]!;
const get = (id: string) => findNode(store.state.doc, id)!.node;

/** 放一个 100×100 的容器；缩放是 1、没有平移，屏幕坐标就是画布坐标。 */
function put(name: string, x: number, y: number, patch: Partial<FrameNode> = {}, parent?: string) {
  const node = { ...createNode("frame", name), x, y, width: 100, height: 100, ...patch };
  const parentId = parent ?? board().id;
  const index = parent ? (get(parent) as FrameNode).children.length : board().children.length;
  store.change([{ type: "insert", parentId, index, node: node as FrameNode }]);
  return node.id;
}

const drag = (gesture: Gesture, to: { x: number; y: number }, held = keys()) => {
  gesture.move(to, held);
};

beforeEach(() => {
  store = new EditorStore(createDocument({ page: "页面 1", artboard: "桌面" }));
  store.set({ view: { x: 0, y: 0, scale: 1 } });
});

describe("框选", () => {
  it("碰到就选中，隐藏和锁定的不选", () => {
    const a = put("甲", 100, 100);
    const b = put("乙", 300, 100);
    put("隐藏", 100, 300, { hidden: true });
    put("锁定", 300, 300, { locked: true });
    put("远处", 900, 700);
    const gesture = marquee(store, { x: 50, y: 50 }, [], []);
    drag(gesture, { x: 350, y: 450 });
    expect(store.state.selection).toEqual([a, b]);
    expect(store.state.marquee).toEqual({ x: 50, y: 50, width: 300, height: 400 });
    gesture.end();
    expect(store.state.marquee).toBeNull();
    expect(store.state.selection).toEqual([a, b]);
  });

  it("按住 Shift 时接着原来的选", () => {
    const a = put("甲", 100, 100);
    const b = put("乙", 300, 100);
    drag(marquee(store, { x: 450, y: 50 }, [a], [a]), { x: 350, y: 150 });
    expect(store.state.selection).toEqual([a, b]);
  });

  it("取消后恢复原来的选中", () => {
    const a = put("甲", 100, 100);
    const b = put("乙", 300, 100);
    const gesture = marquee(store, { x: 250, y: 50 }, [a], []);
    drag(gesture, { x: 350, y: 150 });
    expect(store.state.selection).toEqual([b]);
    gesture.cancel();
    expect(store.state.selection).toEqual([a]);
    expect(store.state.marquee).toBeNull();
  });
});

describe("吸附", () => {
  it("移动时吸到旁边元素的边上并显示参考线，松手后参考线消失", () => {
    put("甲", 100, 100);
    const b = put("乙", 300, 400);
    store.select(b);
    const gesture = moveNodes(store, { x: 350, y: 450 });
    drag(gesture, { x: 154, y: 480 });
    expect(get(b)).toMatchObject({ x: 100, y: 430 });
    expect(store.state.guides).toContainEqual({ axis: "x", at: 100, from: 100, to: 530 });
    gesture.end();
    expect(store.state.guides).toEqual([]);
  });

  it("离得远不吸，按住 Ctrl 也不吸", () => {
    put("甲", 100, 100);
    const b = put("乙", 300, 400);
    store.select(b);
    const gesture = moveNodes(store, { x: 350, y: 450 });
    drag(gesture, { x: 160, y: 480 });
    expect(get(b).x).toBe(110);
    drag(gesture, { x: 154, y: 480 }, keys({ ctrlKey: true }));
    expect(get(b).x).toBe(104);
    expect(store.state.guides).toEqual([]);
  });

  it("放大后吸附距离按屏幕算", () => {
    put("甲", 100, 100);
    const b = put("乙", 300, 400);
    store.select(b);
    store.set({ view: { x: 0, y: 0, scale: 4 } });
    drag(moveNodes(store, { x: 1400, y: 1800 }), { x: 1400 - 196 * 4, y: 1920 });
    expect(get(b).x).toBe(104);
  });

  it("改大小时只吸正在拖的那条边", () => {
    put("甲", 300, 100);
    const b = put("乙", 100, 400);
    store.select(b);
    drag(resizeSelected(store, { x: 200, y: 450 }, "e"), { x: 297, y: 450 });
    expect(get(b)).toMatchObject({ x: 100, width: 200 });
  });

  it("容器里的元素按画布位置吸附", () => {
    const outer = put("外", 200, 200, { width: 400, height: 400 });
    const inner = put("内", 50, 50, {}, outer);
    store.select(inner);
    drag(moveNodes(store, { x: 300, y: 300 }), { x: 253, y: 330 });
    expect(get(inner)).toMatchObject({ x: 0, y: 80 });
  });

  it("画新元素时终点吸附", () => {
    put("甲", 300, 100);
    const gesture = create(store, { x: 100, y: 400 }, "frame", "新")!;
    drag(gesture, { x: 296, y: 550 });
    gesture.end();
    expect(board().children.at(-1)).toMatchObject({ x: 100, y: 400, width: 200, height: 150 });
  });
});

describe("在自动布局里拖", () => {
  let row: string;
  let ids: string[];
  const order = () => (get(row) as FrameNode).children.map((n) => n.id);

  beforeEach(() => {
    row = put("横排", 100, 100, { width: 600, height: 120, layout: "row", gap: 10 });
    ids = ["一", "二", "三"].map((name) => put(name, 0, 0, {}, row));
  });

  it("拖动改先后顺序，一次撤销就恢复", () => {
    const [a, b, c] = ids as [string, string, string];
    store.select(a);
    const gesture = moveNodes(store, { x: 150, y: 150 });
    drag(gesture, { x: 290, y: 150 });
    gesture.end();
    expect(order()).toEqual([b, a, c]);
    expect(get(a).x).toBe(110);
    store.undo();
    expect(order()).toEqual([a, b, c]);
    expect(get(a).x).toBe(0);
  });

  it("外面的元素拖到两个之间，就插在那里", () => {
    const [a, b, c] = ids as [string, string, string];
    const d = put("四", 100, 500);
    store.select(d);
    drag(moveNodes(store, { x: 150, y: 550 }), { x: 205, y: 150 });
    expect(order()).toEqual([a, d, b, c]);
    expect(get(d)).toMatchObject({ x: 110, y: 0 });
  });

  it("拖出去后回到画板，其他的补上空位", () => {
    const [a, b] = ids as [string, string];
    store.select(a);
    drag(moveNodes(store, { x: 150, y: 150 }), { x: 450, y: 650 });
    expect(findNode(store.state.doc, a)!.parent.id).toBe(board().id);
    expect(get(b).x).toBe(0);
  });
});

it("拉哪个方向，哪个方向才改成固定大小", () => {
  const box = put("容器", 0, 0, { layout: "row", sizeX: "hug", sizeY: "hug" });
  put("里", 0, 0, {}, box);
  store.select(box);
  drag(resizeSelected(store, { x: 100, y: 50 }, "e"), { x: 180, y: 50 });
  expect(get(box)).toMatchObject({ sizeX: "fixed", width: 180, sizeY: "hug", height: 100 });
});
