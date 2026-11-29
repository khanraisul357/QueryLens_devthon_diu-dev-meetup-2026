/** A plain, copy-safe description of one table as it should appear on screen. */
export const view = (title, cols, rows, extra = {}) => ({
  title,
  cols: cols.map((c) => c.label || c.n || c.name),
  rows: rows.map((r) => ({ ...r, v: [...r.v] })),
  ...extra,
});
