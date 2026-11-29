const TOLERANCE = 0.001;

/** MySQL returns booleans as 0/1 and averages with more decimals than the engine keeps. */
export function sameValue(a, b) {
  if (a === null || b === null) return a === b;
  const x = typeof a === 'boolean' ? Number(a) : a;
  const y = typeof b === 'boolean' ? Number(b) : b;
  if (typeof x === 'number' || typeof y === 'number') return Math.abs(Number(x) - Number(y)) < TOLERANCE;
  return String(x) === String(y);
}

const sameRow = (a, b) => a.length === b.length && a.every((value, i) => sameValue(value, b[i]));

function sameRowsAnyOrder(a, b) {
  const remaining = [...b];
  return a.every((row) => {
    const i = remaining.findIndex((other) => sameRow(row, other));
    if (i >= 0) remaining.splice(i, 1);
    return i >= 0;
  });
}

/** @returns {'match'|'order'|'differ'} */
export function compareResults(local, server) {
  if (local.columns.length !== server.columns.length || local.rows.length !== server.rows.length)
    return 'differ';
  if (local.rows.every((row, i) => sameRow(row, server.rows[i]))) return 'match';
  if (!sameRowsAnyOrder(local.rows, server.rows)) return 'differ';
  // Without ORDER BY a database may return rows in any order.
  return local.ordered ? 'order' : 'match';
}
