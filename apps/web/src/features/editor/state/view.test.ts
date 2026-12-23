import { describe, expect, it } from "vitest";
import { fit, resize, toScreen, toWorld, zoomAt } from "./view.ts";

const box = { x: 10, y: 20, width: 100, height: 50 };

describe("视口", () => {
  it("缩放时光标下的点不动", () => {
    const at = { x: 300, y: 200 };
    const before = { x: 40, y: -10, scale: 0.5 };
    const after = zoomAt(before, at, 3);
    expect(after.scale).toBe(1.5);
    expect(toWorld(after, at).x).toBeCloseTo(toWorld(before, at).x);
    expect(toWorld(after, at).y).toBeCloseTo(toWorld(before, at).y);
  });

  it("缩放有上下限", () => {
    const view = { x: 0, y: 0, scale: 1 };
    expect(zoomAt(view, view, 1e9).scale).toBe(16);
    expect(zoomAt(view, view, 1e-9).scale).toBe(0.02);
  });

  it("适应画布时居中，小的不放大", () => {
    const size = { width: 1000, height: 800 };
    expect(fit([box], size).scale).toBe(1);
    const big = { x: -500, y: 0, width: 4000, height: 1000 };
    const shown = toScreen(fit([big], size), big);
    expect(shown.x).toBeCloseTo(1000 - shown.x - shown.width);
    expect(shown.y).toBeCloseTo(800 - shown.y - shown.height);
    expect(shown.x).toBeGreaterThanOrEqual(0);
  });
});

describe("拖手柄", () => {
  it("拖左上角时右下角不动", () => {
    expect(resize(box, "nw", { x: 30, y: 10 }, false)).toEqual({
      x: 40,
      y: 30,
      width: 70,
      height: 40,
    });
  });

  it("拖过头时停在 1，对边仍不动", () => {
    expect(resize(box, "w", { x: 500, y: 0 }, false)).toMatchObject({ x: 109, width: 1 });
  });

  it("保持比例", () => {
    expect(resize(box, "se", { x: 100, y: 0 }, true)).toMatchObject({ width: 200, height: 100 });
    expect(resize(box, "e", { x: 100, y: 0 }, true)).toMatchObject({ width: 200, height: 100 });
  });
});
