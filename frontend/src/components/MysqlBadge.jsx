const LABELS = {
  checking: 'Checking with MySQL…',
  match: '✓ Same result as MySQL',
  order: '✓ Same rows as MySQL, tied rows in a different order',
  differ: '✕ MySQL returned a different result',
  rejected: 'MySQL did not run this query',
  unavailable: 'MySQL check unavailable. The steps still work.',
};

export default function MysqlBadge({ check }) {
  if (!check) return null;
  return (
    <span className={`check ${check.status}`} role="status" title={check.message}>
      {LABELS[check.status]}
      {check.status === 'rejected' && check.message && `: ${check.message}`}
    </span>
  );
}
