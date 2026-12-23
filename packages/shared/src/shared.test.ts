import { expect, test } from "vitest";
import { AppError, newId, resolveRegion } from "./index.ts";

test("主键是递增的 UUIDv7", () => {
  const ids = Array.from({ length: 200 }, () => newId());
  expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
  expect([...ids].sort()).toEqual(ids);
});

test("国内区还没开放：不管选什么、从哪来都落在海外区", () => {
  expect(resolveRegion({})).toBe("global");
  expect(resolveRegion({ country: "CN" })).toBe("global");
  expect(resolveRegion({ country: "CN" }, "cn")).toBe("global");
  expect(resolveRegion({}, "global")).toBe("global");
});

test("业务错误带状态码", () => {
  expect(new AppError("conflict", "x").status).toBe(409);
});
