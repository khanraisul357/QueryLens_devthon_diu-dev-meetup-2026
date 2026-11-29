import { forwardRef, useRef } from 'react';
import DataTable from './DataTable.jsx';
import MysqlBadge from './MysqlBadge.jsx';
import { useRowAnimation } from '../hooks/useRowAnimation.js';

/** The "lens": explains the current step and shows the tables as they are right now. */
const Stage = forwardRef(function Stage({ player, step, check, hidden }, ref) {
  const { editing, at } = player;
  const outputRef = useRef(null);
  useRowAnimation(outputRef, step, at);

  return (
    <section
      id="stage"
      hidden={hidden}
      ref={ref}
      tabIndex={-1}
      aria-label="Output"
      className={editing ? 'stale' : ''}
    >
      <div className="explain">
        <span className="clause">{editing ? 'EDITING' : step.clause}</span>
        <h3>{editing ? 'Press Visualize to run your changes' : step.title}</h3>
        <p>{editing ? 'Every run starts again from the same sample data.' : step.detail}</p>
        {!editing && step.clause === 'RESULT' && <MysqlBadge check={check} />}
      </div>
      <div className="scroll" id="out" ref={outputRef} tabIndex={0} aria-label="Tables for this step">
        {step.error && (
          <div className="errbox" role="alert">
            <strong>{step.error.message}</strong>
            <p>{step.error.hint || 'Edit the statement and run it again.'}</p>
          </div>
        )}
        {step.views.map((view) => (
          <DataTable key={view.title} view={view} />
        ))}
        {!step.views.length && !step.error && <p className="empty">This step changes no table.</p>}
      </div>
      <div className="dbbar">
        <span>{player.dialect.name} rules, simulated:</span>
        {step.db.map((t) => (
          <span className="chip" key={t.name}>
            {t.name} · {t.n} rows
          </span>
        ))}
        {step.tx && (
          <span className="chip tx">
            Transaction open{step.tx.points.length > 0 && ` · savepoint ${step.tx.points.join(', ')}`}
          </span>
        )}
      </div>
    </section>
  );
});

export default Stage;
