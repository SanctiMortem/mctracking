/** A theme colour (#rrggbb) seen through: `alpha` from 0 to 1. */
export const seeThrough = (hex: string, alpha: number): string => `${hex.slice(0, 7)}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
