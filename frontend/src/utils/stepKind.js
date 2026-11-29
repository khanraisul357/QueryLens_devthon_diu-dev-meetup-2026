/** Groups step clauses into families, used for the badges in the tree and flow chart. */
const FAMILIES = {
  read: ['FROM', 'SCAN'],
  join: ['JOIN'],
  filter: ['WHERE', 'HAVING', 'DISTINCT'],
  group: ['GROUP BY'],
  shape: ['SELECT', 'ORDER BY', 'LIMIT', 'TOP', 'FETCH', 'OFFSET'],
  result: ['RESULT'],
  control: ['BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'GRANT', 'REVOKE'],
  error: ['ERROR'],
};

export const baseClause = (clause) => clause.split('Subquery · ').pop();

export function stepKind(clause) {
  const base = baseClause(clause);
  return Object.keys(FAMILIES).find((family) => FAMILIES[family].includes(base)) || 'change';
}

/** Rows that went into a step and rows that carry on, when a step shows a single table. */
export function rowStats(step) {
  if (step.views.length !== 1) return null;
  const { rows } = step.views[0];
  const removed = rows.filter((r) => r.state === 'drop').length;
  return { total: rows.length, removed, kept: rows.length - removed };
}

export function rowSummary(step) {
  const stats = rowStats(step);
  if (!stats) return step.views.length ? `${step.views.length} tables` : 'no table change';
  if (stats.removed) return `${stats.kept} of ${stats.total} rows pass`;
  return `${stats.total} row${stats.total === 1 ? '' : 's'}`;
}
