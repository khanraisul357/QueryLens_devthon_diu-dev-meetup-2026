import { Fragment, useEffect, useRef } from 'react';

/** Every step in the order the database performs it. */
export default function StepList({ steps, at, onSelect }) {
  const listRef = useRef(null);

  // Scroll inside the list only, so the page itself never jumps.
  useEffect(() => {
    const list = listRef.current;
    const item = list.querySelector('[aria-current="step"]')?.parentElement;
    if (!item) return;
    const above = item.offsetTop < list.scrollTop;
    const below = item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight;
    if (above || below) list.scrollTop = item.offsetTop - list.clientHeight / 2;
  }, [at, steps]);

  return (
    <section id="rail" aria-label="Execution order">
      <div className="head">
        <h2>Order of execution</h2>
      </div>
      <ol id="steps" ref={listRef}>
        {steps.map((step, i) => (
          <Fragment key={i}>
            {step.total > 1 && step.stmtNo !== steps[i - 1]?.stmtNo && (
              <li className="sep">
                Statement {step.stmtNo} of {step.total}
              </li>
            )}
            <li>
              <button
                type="button"
                aria-current={i === at ? 'step' : undefined}
                onClick={(e) => onSelect(i, e)}
              >
                <span className="n">{i + 1}</span>
                <span className="text">
                  <b>{step.clause}</b>
                  <span>{step.title}</span>
                </span>
              </button>
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
