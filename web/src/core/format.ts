export const fixed = (v: number, d = 1) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export const int = (v: number) => Math.round(v).toLocaleString('en-US');

/** Cost as shown in tables and HUDs: thousands separators, one decimal. */
export const cost = (v: number | null) => (v === null ? '-' : fixed(v, 1));
