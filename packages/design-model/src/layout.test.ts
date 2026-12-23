import { describe, expect, it } from "vitest";
import {
  apply,
  type DesignDocument,
  documentSchema,
  findNode,
  type FrameNode,
  parseDocument,
  SCHEMA_VERSION,
} from "./index.ts";

const child = (id: string, patch: object = {}) => ({
  id,
  type: "frame",
  name: id,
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
  children: [],
  ...patch,
});

const raw = (schemaVersion: number, row: object, artboard: object = {}) => ({
  schemaVersion,
  pages: [
    {
      id: "p",
      name: "p",
      artboards: [
        {
          id: "a",
          name: "a",
          device: "custom",
          x: 0,
          y: 0,
          width: 1000,
          height: 1000,
          fill: "#ffffff",
          children: [child("r", { width: 400, height: 200, ...row })],
          ...artboard,
        },
      ],
    },
  ],
});

/** 一个 400×200 的容器，里面是 100×50 的 x 和 y，已经排好。 */
const arranged = (patch: object, children = [child("x"), child("y")]) =>
  apply(documentSchema.parse(raw(SCHEMA_VERSION, { children, ...patch })), []).doc;

const places = (doc: DesignDocument) =>
  (findNode(doc, "r")!.node as FrameNode).children.map((n) => [n.x, n.y]);

const spaced = { gap: 10, paddingX: 5, paddingY: 7 };

describe("自动布局", () => {
  it.each([
    ["横排", { layout: "row", ...spaced }, [5, 7, 115, 7]],
    ["竖排", { layout: "column", ...spaced }, [5, 7, 5, 67]],
    ["居中", { layout: "row", justifyContent: "center", alignItems: "center" }, [100, 75, 200, 75]],
    ["靠后", { layout: "row", justifyContent: "end", alignItems: "end" }, [200, 150, 300, 150]],
    ["两端撑开", { layout: "row", justifyContent: "between" }, [0, 0, 300, 0]],
    ["不用", { layout: "none" }, [10, 20, 10, 20]],
  ])("%s", (_name, patch, expected) => {
    expect(places(arranged(patch)).flat()).toEqual(expected);
  });

  it("隐藏的不占地方", () => {
    const doc = arranged({ layout: "row" }, [child("x", { hidden: true }), child("y")]);
    expect(places(doc)[1]).toEqual([0, 0]);
  });

  it("子元素变大后面的跟着挪，撤销能完全还原", () => {
    const before = arranged({ layout: "row" });
    const { doc, undo } = apply(before, [{ type: "set", id: "x", patch: { width: 150 } }]);
    expect(places(doc)).toEqual([
      [0, 0],
      [150, 0],
    ]);
    expect(apply(doc, undo).doc).toEqual(before);
  });

  it.each([1, 2])("版本 %i 的文件能打开，位置和大小不变", (version) => {
    const doc = parseDocument(raw(version, { children: [child("x")] }));
    expect(doc.schemaVersion).toBe(SCHEMA_VERSION);
    expect(findNode(doc, "r")!.node).toMatchObject({ layout: "none", gap: 0, sizeX: "fixed" });
    expect(places(doc)).toEqual([[10, 20]]);
    expect(size(doc, "r")).toEqual([400, 200]);
  });
});

const size = (doc: DesignDocument, id: string) => {
  const { width, height } = findNode(doc, id)!.node;
  return [width, height];
};

describe("随内容和填满", () => {
  const hug = { sizeX: "hug", sizeY: "hug" };

  it("容器随内容变大小", () => {
    const doc = arranged({ layout: "row", ...spaced, ...hug });
    expect(size(doc, "r")).toEqual([220, 64]);
    const wider = apply(doc, [{ type: "set", id: "x", patch: { width: 150, height: 80 } }]);
    expect(size(wider.doc, "r")).toEqual([270, 94]);
    expect(apply(wider.doc, wider.undo).doc).toEqual(doc);
  });

  it("没有看得见的子元素时保持原大小", () => {
    expect(size(arranged({ layout: "row", ...hug }, []), "r")).toEqual([400, 200]);
    const hidden = [child("x", { hidden: true })];
    expect(size(arranged({ layout: "row", ...hug }, hidden), "r")).toEqual([400, 200]);
  });

  it("填满的平分剩下的地方", () => {
    const doc = arranged({ layout: "row", ...spaced }, [
      child("x", { sizeX: "fill", sizeY: "fill" }),
      child("y"),
      child("z", { sizeX: "fill" }),
    ]);
    expect(size(doc, "x")).toEqual([135, 186]);
    expect(size(doc, "z")).toEqual([135, 50]);
    expect(places(doc).map(([x]) => x)).toEqual([5, 150, 260]);
  });

  it("放不下时填满的最小是 1", () => {
    const doc = arranged({ layout: "row" }, [
      child("x", { width: 500 }),
      child("y", { sizeX: "fill" }),
    ]);
    expect(size(doc, "y")).toEqual([1, 50]);
  });

  it("随内容的容器里：沿排列方向保持原大小，另一方向跟着最大的走", () => {
    const doc = arranged({ layout: "column", ...hug }, [
      child("x", { width: 300 }),
      child("y", { sizeX: "fill", sizeY: "fill" }),
    ]);
    expect(size(doc, "r")).toEqual([300, 100]);
    expect(size(doc, "y")).toEqual([300, 50]);
  });

  it("一层套一层：里面变大，外面和旁边都跟着变", () => {
    const inner = child("in", { layout: "row", ...hug, children: [child("x")] });
    const doc = arranged({ layout: "row" }, [inner, child("y", { sizeX: "fill" })]);
    expect(size(doc, "y")).toEqual([300, 50]);
    const { doc: next } = apply(doc, [{ type: "set", id: "x", patch: { width: 250 } }]);
    expect(size(next, "in")).toEqual([250, 50]);
    expect(size(next, "y")).toEqual([150, 50]);
    expect(places(next)[1]).toEqual([250, 0]);
  });

  it("父容器没开自动布局时，填满不起作用", () => {
    const doc = arranged({ layout: "none" }, [child("x", { sizeX: "fill" })]);
    expect(size(doc, "x")).toEqual([100, 50]);
  });

  it("画板也能排，还能随内容变高", () => {
    const board = { layout: "column", paddingX: 20, paddingY: 30, sizeY: "hug" };
    const { doc } = apply(documentSchema.parse(raw(SCHEMA_VERSION, { sizeX: "fill" }, board)), []);
    expect(doc.pages[0]!.artboards[0]).toMatchObject({ width: 1000, height: 260 });
    expect(findNode(doc, "r")!.node).toMatchObject({ x: 20, y: 30, width: 960, height: 200 });
  });

  it("排好以后再算一遍，什么都不变", () => {
    const doc = arranged({ layout: "row", gap: 0.1, ...hug, sizeX: "fixed", width: 100 }, [
      child("x", { sizeX: "fill" }),
      child("y", { sizeX: "fill", sizeY: "fill" }),
      child("z", { sizeX: "fill" }),
    ]);
    expect(apply(structuredClone(doc), []).doc).toEqual(doc);
  });
});
