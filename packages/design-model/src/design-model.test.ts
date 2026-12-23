import { describe, expect, it } from "vitest";
import {
  apply,
  childrenOf,
  cloneNode,
  containerAt,
  type DesignDocument,
  type DesignNode,
  findNode,
  type FrameNode,
  InvalidDocument,
  nextArtboardPosition,
  type Op,
  parseDocument,
  SCHEMA_VERSION,
} from "./index.ts";

const box = {
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  hidden: false,
  locked: false,
  opacity: 1,
  fill: null,
  stroke: null,
  strokeWidth: 0,
  radius: 0,
};
const text = (id: string): DesignNode => ({
  ...box,
  id,
  type: "text",
  name: id,
  text: "你好",
  color: "#111111",
  fontSize: 16,
  fontWeight: 400,
  align: "left",
});
const frame = (id: string, children: DesignNode[]): FrameNode => ({
  ...box,
  id,
  type: "frame",
  name: id,
  layout: "none",
  gap: 0,
  paddingX: 0,
  paddingY: 0,
  justifyContent: "start",
  alignItems: "start",
  children,
});
const board = (id: string, x: number, children: DesignNode[]) => ({
  id,
  name: id,
  device: "mobile" as const,
  x,
  y: 0,
  width: 390,
  height: 844,
  fill: "#ffffff",
  children,
});
const doc: DesignDocument = {
  schemaVersion: SCHEMA_VERSION,
  pages: [
    {
      id: "p",
      name: "p",
      artboards: [board("a", 0, [text("t1"), frame("f", [text("t2")])]), board("b", 500, [])],
    },
  ],
};

describe("op", () => {
  const cases: Record<string, Op[]> = {
    插入: [{ type: "insert", parentId: "f", index: 0, node: text("new") }],
    删除: [{ type: "remove", id: "f" }],
    移到别的画板: [{ type: "move", id: "t2", parentId: "b", index: 0 }],
    同层换顺序: [{ type: "move", id: "t1", parentId: "a", index: 1 }],
    改属性: [{ type: "set", id: "t2", patch: { x: 5, text: "改了" } }],
    加画板: [{ type: "insertArtboard", pageId: "p", index: 1, artboard: board("c", 900, []) }],
    删画板: [{ type: "removeArtboard", id: "a" }],
    改画板: [{ type: "setArtboard", id: "a", patch: { name: "首页", width: 400 } }],
    连着几步: [
      { type: "remove", id: "t1" },
      { type: "move", id: "f", parentId: "b", index: 0 },
      { type: "set", id: "f", patch: { name: "x" } },
    ],
  };
  it.each(Object.entries(cases))("%s：结果合规，撤销后回到原样", (_, ops) => {
    const { doc: next, undo } = apply(doc, ops);
    expect(next).not.toEqual(doc);
    expect(parseDocument(next)).toEqual(next);
    expect(apply(next, undo).doc).toEqual(doc);
  });

  it("没碰到的部分还是同一个对象", () => {
    const { doc: next } = apply(doc, [{ type: "set", id: "t2", patch: { x: 1 } }]);
    expect(next.pages[0]?.artboards[1]).toBe(doc.pages[0]?.artboards[1]);
    expect(findNode(next, "t1")?.node).toBe(findNode(doc, "t1")?.node);
  });

  it("元素没有的属性忽略掉", () => {
    const { doc: next } = apply(doc, [{ type: "set", id: "f", patch: { text: "x" } }]);
    expect(next).toEqual(doc);
  });

  it("不能移进自己里面，也不能动不存在的东西", () => {
    expect(() => apply(doc, [{ type: "move", id: "f", parentId: "f", index: 0 }])).toThrow();
    expect(() => apply(doc, [{ type: "remove", id: "none" }])).toThrow();
    expect(() =>
      apply(doc, [{ type: "insert", parentId: "t1", index: 0, node: text("n") }]),
    ).toThrow();
  });
});

describe("查找", () => {
  it("算出嵌套元素在画布上的位置", () => {
    expect(findNode(doc, "t2")?.origin).toEqual({ x: 20, y: 40 });
  });
  it("找到最里层的容器，跳过正在拖的", () => {
    expect(containerAt(doc, { x: 15, y: 25 })?.container.id).toBe("f");
    expect(containerAt(doc, { x: 15, y: 25 }, ["f"])?.container.id).toBe("a");
    expect(containerAt(doc, { x: 450, y: 25 })).toBeUndefined();
  });
  it("新画板排在最右边", () => {
    expect(nextArtboardPosition(doc)).toEqual({ x: 970, y: 0 });
  });
  it("复制时里外都换编号", () => {
    let n = 0;
    const copy = cloneNode(frame("f", [text("t")]), () => `n${String(n++)}`);
    expect([copy.id, childrenOf(copy)[0]?.id]).toEqual(["n0", "n1"]);
  });
});

describe("parseDocument", () => {
  const withNode = (node: object) => ({
    ...doc,
    pages: [{ id: "p", name: "p", artboards: [{ ...board("a", 0, []), children: [node] }] }],
  });
  it("丢掉没定义的字段", () => {
    expect(parseDocument({ ...doc, extra: 1 })).toEqual(doc);
  });
  const image = { ...box, id: "i", type: "image", name: "i", alt: "" };
  it.each([
    ["不是对象", null],
    ["版本不认识", { ...doc, schemaVersion: 99 }],
    ["编号重复", withNode(frame("a", []))],
    ["颜色能夹带样式", withNode({ ...text("t"), color: "red;x" })],
    ["图片地址带脚本", withNode({ ...image, src: "javascript:alert(1)" })],
    ["零字节", withNode({ ...text("t"), text: "\0" })],
    ["残缺字符", withNode({ ...text("t"), text: "\ud800" })],
    ["尺寸不是数", withNode({ ...text("t"), width: Number.NaN })],
  ])("拒绝：%s", (_, input) => {
    expect(() => parseDocument(input)).toThrow(InvalidDocument);
  });
  it("拒绝嵌套过深，不会撑爆调用栈", () => {
    let node = frame("n", []);
    for (let i = 0; i < 20_000; i++) node = frame(`n${String(i)}`, [node]);
    expect(() => parseDocument(withNode(node))).toThrow(InvalidDocument);
  });
});
