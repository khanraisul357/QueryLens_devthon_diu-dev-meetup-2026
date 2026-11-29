import { Fragment, useRef } from 'react';
import { rowStats, rowSummary, stepKind } from '../utils/stepKind.js';
import { useScrollToCurrent } from '../hooks/useScrollToCurrent.js';
import StepControls from './StepControls.jsx';
/** Top-to-bottom flow chart in run order. Filtering steps are drawn as decisions. */
export default function FlowChart({ steps, at, onSelect }) {
  const ref = useRef(null);
  useScrollToCurrent(ref, at, steps);

  return (
    <div className="panel" ref={ref} data-arrows tabIndex={0} aria-label="Flow chart">
	<StepControls steps={steps} at={at} onSelect={onSelect} />  
	<ol className="flow">
        <li className="terminal">Start</li>
        {steps.map((step, i) => {
          const kind = stepKind(step.clause);
          const stats = rowStats(step);
          const decision = kind === 'filter';
          const newStatement = step.total > 1 && step.stmtNo !== steps[i - 1]?.stmtNo;
          return (
            <Fragment key={i}>
              {newStatement && (
                <li className="statement">
                  Statement {step.stmtNo} of {step.total}
                </li>
              )}
              <li className={`link${step.depth ? ' sub' : ''}`}>
                <button
                  type="button"
                  className={`box ${kind}${decision ? ' decision' : ''}${i > at ? ' upcoming' : ''}`}
                  aria-current={i === at ? 'step' : undefined}
                  onClick={(event) => onSelect(i, event)}
                >
                  <span className="badge">
                    {i + 1}. {step.clause}
                  </span>
                  <strong>{step.title}</strong>
                  <span className="meta">{rowSummary(step)}</span>
                </button>
                {decision && stats?.removed > 0 && (
                  <span className="rejected">✕ {stats.removed} removed</span>
                )}
              </li>
            </Fragment>
          );
        })}
        <li className="link">
          <span className="terminal">End</span>
        </li>
      </ol>
    </div>
  );
}
