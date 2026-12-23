import { artboards, documentSchema, findNode, type NodeType } from "@whimview/design-model";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addArtboard,
  addAtCenter,
  arrange,
  copySelected,
  createDocument,
  createNode,
  dropTarget,
  duplicateSelected,
  moveOps,
  paste,
  removeSelected,
  selectedPlaces,
} from "./actions.ts";
import { EditorStore } from "./store.ts";

const TYPES: NodeType[] = ["frame", "text", "button", "input", "image", "icon"];

let store: EditorStore;
const board = () => artboards(store.state.doc)[0]!;
const names = () => board().children.map((n) => n.name);
const only = () => store.state.selection[0]!;
const add = (type: NodeType, name: string) => {
  store.select(board().id);
  addAtCenter(store, type, name);
  return only();
};

beforeEach(() => {
  store = new EditorStore(createDocument({ page: "页面 1", artboard: "桌面" }));
});

describe("新建", () => {
  it.each(TYPES)("%s 的默认值能通过存储校验", (type) => {
    add(type, "名字");
    expect(documentSchema.safeParse(store.state.doc).success).toBe(true);
  });

  it("放在画板正中并选中", () => {
    const id = add("button", "按钮");
    const place = findNode(store.state.doc, id)!;
    expect(place.node).toMatchObject({ x: 660, y: 430 });
  });

  it("选中容器时放进容器里", () => {
    const frame = add("frame", "容器");
    addAtCenter(store, "icon", "图标");
    expect(findNode(store.state.doc, only())?.parent.id).toBe(frame);
  });

  it("新画板不和原来的重叠", () => {
    addArtboard(store, "mobile", "手机");
    const [first, second] = artboards(store.state.doc);
    expect(second!.x).toBeGreaterThanOrEqual(first!.x + first!.width);
    expect(store.state.selection).toEqual([second!.id]);
  });
});

describe("对选中的元素", () => {
  it("复制出来的有新 id，一次撤销就没了", () => {
    const id = add("text", "甲");
    duplicateSelected(store);
    expect(names()).toEqual(["甲", "甲"]);
    expect(only()).not.toBe(id);
    store.undo();
    expect(names()).toEqual(["甲"]);
  });

  it("剪贴板连着贴，每次错开一点", () => {
    const id = add("text", "甲");
    const { x } = findNode(store.state.doc, id)!.node;
    copySelected(store);
    paste(store);
    paste(store);
    expect(board().children.map((n) => n.x - x)).toEqual([0, 20, 40]);
  });

  it("上下移一层，到头就不动", () => {
    add("text", "甲");
    add("text", "乙");
    arrange(store, 1);
    expect(names()).toEqual(["甲", "乙"]);
    arrange(store, -1);
    expect(names()).toEqual(["乙", "甲"]);
  });

  it("锁定的删不掉", () => {
    const id = add("text", "甲");
    store.change([{ type: "set", id, patch: { locked: true } }]);
    removeSelected(store);
    expect(names()).toEqual(["甲"]);
  });

  it("上级也选中时只算上级", () => {
    const frame = add("frame", "容器");
    addAtCenter(store, "icon", "图标");
    const places = selectedPlaces(store.state.doc, [only(), frame]);
    expect(places.map((p) => p.node.id)).toEqual([frame]);
  });
});

describe("拖动", () => {
  it("拖进容器后换到容器里，在画布上的位置不变", () => {
    const frame = add("frame", "容器");
    const box = findNode(store.state.doc, frame)!.origin;
    store.select(board().id);
    const icon = { ...createNode("icon", "图标"), x: 0, y: 0 };
    store.change([{ type: "insert", parentId: board().id, index: 1, node: icon }]);
    const places = selectedPlaces(store.state.doc, [icon.id]);
    const to = { x: box.x + 30, y: box.y + 40 };
    store.change(moveOps(places, to, to, dropTarget(store.state.doc, places, to)));
    const moved = findNode(store.state.doc, icon.id)!;
    expect(moved.parent.id).toBe(frame);
    expect(moved.node).toMatchObject({ x: 30, y: 40 });
    expect(moved.origin).toEqual(to);
  });
});
