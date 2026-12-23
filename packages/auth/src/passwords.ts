import { createHash } from "node:crypto";

const TIMEOUT_MS = 3_000;

/**
 * 查密码是否出现在已知泄露库（Have I Been Pwned）。只发 SHA-1 的前 5 位，
 * 对方看不到密码。查不通就放行：外部服务故障不该让人没法注册。
 */
export async function isPasswordLeaked(
  password: string,
  onError: (error: unknown) => void,
): Promise<boolean> {
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${digest.slice(0, 5)}`, {
      headers: { "add-padding": "true" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`泄露密码查询返回 ${response.status}`);
    const lines = (await response.text()).split(/\r?\n/);
    // 补位行的次数是 0，不算泄露。
    return lines.some((line) => {
      const [suffix, times] = line.split(":");
      return suffix === digest.slice(5) && Number(times) > 0;
    });
  } catch (error) {
    onError(error);
    return false;
  }
}
