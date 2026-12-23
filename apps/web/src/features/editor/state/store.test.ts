import {
  type DesignDocument,
  type DesignNode,
  findNode,
  NO_LAYOUT,
  SCHEMA_VERSION,
} from "@whimview/design-model";
import { beforeEach, describe, expect, it } from "vitest";
import { EditorStore } from "./store.ts";

const node: DesignNode = {
  id: "n1",
  type: "frame",
  name: "容器",
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  hidden: false,
  locked: false,
  opacity: 1,
  fill: null,
  stroke: null,
  strokeWidth: 0,
  radius: 0,
  ...NO_LAYOUT,
  children: [],
};
const doc: DesignDocument = {
  schemaVersion: SCHEMA_VERSION,
  pages: [
    {
      id: "p1",
      name: "页面",
      artboards: [
        {
          id: "a1",
          name: "画板",
          device: "desktop",
          x: 0,
          y: 0,
          width: 1440,
          height: 900,
          fill: "#ffffff",
          ...NO_LAYOUT,
          children: [node],
        },
      ],
    },
  ],
};

let store: EditorStore;
const x = () => findNode(store.state.doc, "n1")?.node.x;
const moveTo = (value: number, key?: string) => {
  store.change([{ type: "set", id: "n1", patch: { x: value } }], key);
};

beforeEach(() => {
  store = new EditorStore(doc);
});

describe("撤销重做", () => {
  it("一次拖动只算一步", () => {
    moveTo(5, "drag");
    moveTo(9, "drag");
    store.seal();
    moveTo(20, "drag");
    store.undo();
    expect(x()).toBe(9);
    store.undo();
    expect(x()).toBe(0);
    expect(store.state.canUndo).toBe(false);
    store.redo();
    store.redo();
    expect(x()).toBe(20);
    expect(store.state.canRedo).toBe(false);
  });

  it("取消拖动不留下记录", () => {
    moveTo(5, "drag");
    store.change([], "drag");
    expect(x()).toBe(0);
    expect(store.state.canUndo).toBe(false);
  });

  it("撤销后再改，就不能重做了", () => {
    moveTo(5);
    store.undo();
    moveTo(7);
    expect(store.state.canRedo).toBe(false);
  });

  it("选中的元素没了就取消选中", () => {
    store.change([{ type: "insert", parentId: "a1", index: 1, node: { ...node, id: "n2" } }]);
    store.select("n2");
    store.set({ editing: "n2" });
    store.undo();
    expect(store.state.selection).toEqual([]);
    expect(store.state.editing).toBeNull();
  });
});

it("只读时改不动，也选不中，只能平移缩放", () => {
  store = new EditorStore(doc, { readOnly: true });
  moveTo(50);
  store.set({ selection: ["n1"], tool: "select", editing: "n1" });
  store.undo();
  expect(store.state).toMatchObject({ doc, tool: "hand", selection: [], editing: null });
  expect(store.state.canUndo).toBe(false);
});

it("位置和尺寸收在允许的范围里", () => {
  store.change([
    { type: "set", id: "n1", patch: { x: 1e9, y: 1.23456, width: -5, height: Number.NaN } },
  ]);
  expect(findNode(store.state.doc, "n1")?.node).toMatchObject({
    x: 100_000,
    y: 1.23,
    width: 1,
    height: 1,
  });
});

it("换成别处改过的设计稿：撤销记录清掉，消失的元素不再选中", () => {
  store.select("n1");
  moveTo(10);
  store.replace({ ...doc, pages: [{ id: "p1", name: "页面", artboards: [] }] });
  expect(x()).toBeUndefined();
  expect(store.state).toMatchObject({ selection: [], canUndo: false, canRedo: false });
});

it("拖动或改字时算正忙", () => {
  expect(store.busy).toBe(false);
  store.gesture = { cancel: () => undefined };
  expect(store.busy).toBe(true);
  store.gesture = null;
  store.set({ editing: "n1" });
  expect(store.busy).toBe(true);
});
