import { useMediaQuery } from '../hooks/useMediaQuery.js';

const MARKS = { keep: ['✓', 'kept'], drop: ['✕', 'removed'], new: ['+', 'added'] };
const format = (value) => (value === null ? 'NULL' : String(value));

/** One table snapshot. Row state is shown by symbol and text, never by colour alone. */
export default function DataTable({ view }) {
  // On narrow screens the reason sits beside the mark, so it is visible without scrolling.
  const narrow = useMediaQuery('(max-width: 820px)');
  const grouped = view.rows.some((r) => r.group !== undefined);
  const reasons = view.rows.some((r) => r.why);
  const marked = grouped || reasons || view.rows.some((r) => r.state);
  const columnClass = (i) => (view.fresh === i ? 'fresh' : view.doomed === i ? 'doomed' : '');
  const reasonHeader = reasons && <th scope="col">Why</th>;
  const reasonCell = (row) => reasons && <td className="why">{row.why}</td>;
  const width = view.cols.length + (marked ? 1 : 0) + (reasons ? 1 : 0);
  const count = view.rows.length;

  return (
    <div className="tbl">
      <table>
        <caption>
          {view.title} ({count} row{count === 1 ? '' : 's'})
        </caption>
        <thead>
          <tr>
            {marked && (
              <th>
                <span className="sr">Status</span>
              </th>
            )}
            {narrow && reasonHeader}
            {view.cols.map((name, i) => (
              <th key={i} scope="col" className={columnClass(i)}>
                {name}
                {view.types && <small>{view.types[i]}</small>}
              </th>
            ))}
            {!narrow && reasonHeader}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.id} data-id={`${view.title}:${row.id}`} className={row.state || undefined}>
              {marked && <StatusCell row={row} grouped={grouped} />}
              {narrow && reasonCell(row)}
              {row.v.map((value, i) => {
                const changed = row.old && i in row.old && row.old[i] !== value;
                const classes = ['v', value === null && 'null', changed && 'changed', columnClass(i)];
                const style = grouped ? { background: `var(--g${row.group % 5})` } : undefined;
                return (
                  <td key={i} className={classes.filter(Boolean).join(' ')} style={style}>
                    {changed && <del>{format(row.old[i])}</del>}
                    {format(value)}
                  </td>
                );
              })}
              {!narrow && reasonCell(row)}
            </tr>
          ))}
          {!count && (
            <tr>
              <td className="empty" colSpan={Math.max(1, width)}>
                {view.cols.length ? 'No rows' : 'No columns yet'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function StatusCell({ row, grouped }) {
  if (grouped) return <td className="st">G{row.group + 1}</td>;
  const mark = MARKS[row.state];
  return (
    <td className="st">
      {mark && (
        <>
          <span aria-hidden="true">{mark[0]}</span>
          <span className="sr">{row.old ? 'changed' : mark[1]}</span>
        </>
      )}
    </td>
  );
}
