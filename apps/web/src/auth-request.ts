/** 页面上能说清楚的登录错误，每一种在文案里都有一句对应的话（auth.errors）。 */
export type AuthErrorCode =
  | "email_invalid"
  | "password_required"
  | "password_short"
  | "password_long"
  | "password_leaked"
  | "email_same"
  | "current_required"
  | "current_wrong"
  | "name_required"
  | "not_fresh"
  | "signed_out"
  | "already_has_password"
  | "last_method"
  | "code_required"
  | "code_wrong"
  | "code_expired"
  | "code_exhausted"
  | "credentials_wrong"
  | "unverified"
  | "account_locked"
  | "too_fast"
  | "network"
  | "unknown";

const FIELDS = ["email", "password", "current", "name", "code"] as const;
export type AuthField = (typeof FIELDS)[number];

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const BY_CODE = new Map<unknown, AuthErrorCode>([
  ["INVALID_EMAIL", "email_invalid"],
  ["INVALID_EMAIL_OR_PASSWORD", "credentials_wrong"],
  ["EMAIL_NOT_VERIFIED", "unverified"],
  ["PASSWORD_TOO_SHORT", "password_short"],
  ["PASSWORD_TOO_LONG", "password_long"],
  ["PASSWORD_COMPROMISED", "password_leaked"],
  ["INVALID_PASSWORD", "current_wrong"],
  ["NAME_REQUIRED", "name_required"],
  ["SESSION_NOT_FRESH", "not_fresh"],
  ["PASSWORD_ALREADY_SET", "already_has_password"],
  ["FAILED_TO_UNLINK_LAST_ACCOUNT", "last_method"],
  ["INVALID_OTP", "code_wrong"],
  ["OTP_EXPIRED", "code_expired"],
]);

/** 同一个 TOO_MANY_ATTEMPTS：429 是这个账号试密码太多次，403 是验证码输错太多次、已作废。 */
export function toAuthError(status: number, code: unknown): AuthErrorCode {
  if (code === "TOO_MANY_ATTEMPTS") return status === 429 ? "account_locked" : "code_exhausted";
  if (status === 429) return "too_fast";
  return BY_CODE.get(code) ?? (status === 401 ? "signed_out" : "unknown");
}

/** 错在哪个输入框；不针对某一格的返回 undefined，显示在表单上方。 */
export function fieldOf(error: AuthErrorCode): AuthField | undefined {
  return FIELDS.find((field) => error.startsWith(`${field}_`));
}

export const checkEmail = (email: string): AuthErrorCode | null =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? null : "email_invalid";

export function checkNewPassword(password: string): AuthErrorCode | null {
  if (password.length < PASSWORD_MIN) return "password_short";
  return password.length > PASSWORD_MAX ? "password_long" : null;
}

export type AuthResult = { ok: true; data: unknown } | { ok: false; error: AuthErrorCode };

/** Agent 请求连接时带来的签名参数；没有就是普通登录。error 是第三方登录退回时加的，不在签名里。 */
export function connectionQuery(search: string): string | null {
  const params = new URLSearchParams(search);
  params.delete("error");
  return params.has("sig") ? params.toString() : null;
}

/** 调登录接口。不抛异常：断网也是一种要告诉用户的结果。 */
export async function authRequest(path: string, body: object = {}): Promise<AuthResult> {
  const query = path.startsWith("/sign-in/") ? connectionQuery(window.location.search) : null;
  let response: Response;
  try {
    response = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(query ? { ...body, oauth_query: query } : body),
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, data };
  const code = (data as { code?: unknown } | null)?.code;
  return { ok: false, error: toAuthError(response.status, code) };
}
