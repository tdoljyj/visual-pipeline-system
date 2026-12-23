import { afterEach, expect, test, vi } from "vitest";
import en from "../messages/en.json" with { type: "json" };
import { authRequest, checkEmail, checkNewPassword, fieldOf, toAuthError } from "./auth-request.ts";

afterEach(() => vi.unstubAllGlobals());

test.each([
  [401, "INVALID_EMAIL_OR_PASSWORD", "credentials_wrong"],
  [403, "EMAIL_NOT_VERIFIED", "unverified"],
  [429, "TOO_MANY_ATTEMPTS", "account_locked"],
  [403, "TOO_MANY_ATTEMPTS", "code_exhausted"],
  [429, undefined, "too_fast"],
  [400, "PASSWORD_COMPROMISED", "password_leaked"],
  [400, "INVALID_PASSWORD", "current_wrong"],
  [400, "NAME_REQUIRED", "name_required"],
  [403, "SESSION_NOT_FRESH", "not_fresh"],
  [400, "PASSWORD_ALREADY_SET", "already_has_password"],
  [400, "FAILED_TO_UNLINK_LAST_ACCOUNT", "last_method"],
  [401, undefined, "signed_out"],
  [500, undefined, "unknown"],
])("接口回 %i %s 时提示 %s", (status, code, expected) => {
  expect(toAuthError(status, code)).toBe(expected);
  expect(en.auth.errors).toHaveProperty(expected);
});

test("能定位到输入框的错误才标在输入框上", () => {
  expect(fieldOf("password_short")).toBe("password");
  expect(fieldOf("code_exhausted")).toBe("code");
  expect(fieldOf("email_invalid")).toBe("email");
  expect(fieldOf("current_wrong")).toBe("current");
  expect(fieldOf("name_required")).toBe("name");
  for (const code of ["credentials_wrong", "already_has_password", "not_fresh"] as const)
    expect(fieldOf(code)).toBeUndefined();
});

test("提交前检查邮箱和新密码", () => {
  expect(checkEmail("a@b.co")).toBeNull();
  for (const bad of ["", "a", "a@b", "a b@c.co"]) expect(checkEmail(bad)).toBe("email_invalid");
  expect(checkNewPassword("1234567")).toBe("password_short");
  expect(checkNewPassword("12345678")).toBeNull();
  expect(checkNewPassword("x".repeat(129))).toBe("password_long");
});

test("断网和不是 JSON 的回答都变成能显示的错误", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
  expect(await authRequest("/sign-out")).toEqual({ ok: false, error: "network" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
  expect(await authRequest("/sign-out")).toEqual({ ok: false, error: "unknown" });
});
