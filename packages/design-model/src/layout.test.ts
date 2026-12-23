import { describe, expect, it } from "vitest";
import {
  apply,
  type DesignDocument,
  documentSchema,
  findNode,
  type FrameNode,
  parseDocument,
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

const raw = (schemaVersion: number, row: object) => ({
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
        },
      ],
    },
  ],
});

/** 一个 400×200 的容器，里面是 100×50 的 x 和 y，已经排好。 */
const arranged = (patch: object, children = [child("x"), child("y")]) =>
  apply(documentSchema.parse(raw(2, { children, ...patch })), []).doc;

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

  it("旧版本的文件能打开，位置不变", () => {
    const doc = parseDocument(raw(1, { children: [child("x")] }));
    expect(doc.schemaVersion).toBe(2);
    expect(findNode(doc, "r")!.node).toMatchObject({ layout: "none", gap: 0 });
    expect(places(doc)).toEqual([[10, 20]]);
  });
});
