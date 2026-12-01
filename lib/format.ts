/** A whole number as people write it: floored, with thousands separators. */
export const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");
