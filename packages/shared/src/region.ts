/** 会员所属地区：决定支付渠道、价格表、发票和条款。第一阶段只开放海外区。 */
export const REGIONS = ["global", "cn"] as const;
export type Region = (typeof REGIONS)[number];

export const OPEN_REGIONS: readonly Region[] = ["global"];

export interface RegionSignals {
  /** 边缘网络给出的国家代码（ISO 3166-1 alpha-2），没有就不传。 */
  country?: string | undefined;
}

/**
 * 判定新用户的所属地区。判定方式还没定（用户自选、按 IP，或两者结合），
 * 所有调用方只走这个函数，以后定了只改这里。
 */
export function resolveRegion(_signals: RegionSignals, userChoice?: Region): Region {
  return userChoice && OPEN_REGIONS.includes(userChoice) ? userChoice : "global";
}
