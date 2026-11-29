import { useEffect, useRef, useState } from 'react';
import DataTable from './DataTable.jsx';
import { useScrollToCurrent } from '../hooks/useScrollToCurrent.js';
import { stepKind } from '../utils/stepKind.js';

const OPEN_ALL_LIMIT = 20;

/** Every version of the tables, one card per step. Each card can be minimized. */
export default function VersionList({ steps, at, onSelect }) {
  const ref = useRef(null);
  // Long scripts start with only the current card open, to stay fast.
  const [open, setOpen] = useState(
    () => new Set(steps.length <= OPEN_ALL_LIMIT ? steps.map((_, i) => i) : [at]),
  );
  useEffect(() => {
    if (steps.length > OPEN_ALL_LIMIT) setOpen((before) => new Set(before).add(at));
  }, [at, steps]);
  useScrollToCurrent(ref, at, steps);

  const toggle = (i) =>
    setOpen((before) => {
      const next = new Set(before);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  return (
    <div className="panel" ref={ref} data-arrows tabIndex={0} aria-label="All table versions">
      <div className="toolbar">
        <button type="button" onClick={() => setOpen(new Set(steps.map((_, i) => i)))}>
          Open all
        </button>
        <button type="button" onClick={() => setOpen(new Set())}>
          Minimize all
        </button>
      </div>
      {steps.map((step, i) => (
        <article
          key={i}
          className={`version ${stepKind(step.clause)}`}
          aria-current={i === at ? 'step' : undefined}
        >
          <header>
            <button type="button" className="toggle" aria-expanded={open.has(i)} onClick={() => toggle(i)}>
              <span aria-hidden="true">{open.has(i) ? '▾' : '▸'}</span>
              <span className="badge">
                {i + 1}. {step.clause}
              </span>
              <span className="what">{step.title}</span>
            </button>
            <button type="button" className="goto" onClick={(event) => onSelect(i, event)}>
              Go to step<span className="sr"> {i + 1}</span>
            </button>
          </header>
          {open.has(i) && (
            <div className="body">
              {step.error && <p className="errbox">{step.error.hint || step.error.message}</p>}
              {step.views.map((view) => (
                <DataTable key={view.title} view={view} />
              ))}
              {!step.views.length && !step.error && <p className="empty">This step changes no table.</p>}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
