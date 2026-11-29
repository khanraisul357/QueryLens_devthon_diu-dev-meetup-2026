import { useMemo, useRef } from 'react';
import { buildTree, layoutTree, NODE_HEIGHT, NODE_WIDTH } from '../utils/tree.js';
import { rowSummary, stepKind } from '../utils/stepKind.js';
import { useScrollToCurrent } from '../hooks/useScrollToCurrent.js';
import StepControls from './StepControls.jsx';
/** Query-plan style tree. Read it from the bottom up; the number on each card is its run order. */
export default function ExecutionTree({ steps, at, onSelect }) {
  const layout = useMemo(() => layoutTree(buildTree(steps)), [steps]);
  const ref = useRef(null);
  useScrollToCurrent(ref, at, steps);

  return (
    <div className="panel" ref={ref} data-arrows tabIndex={0} aria-label="Execution tree">
	<StepControls steps={steps} at={at} onSelect={onSelect} />
	<p className="hint">Runs from the top down. Numbers show the order. Dashed lines are subqueries.</p>
      <div className="tree" style={{ width: layout.width, height: layout.height }}>
	  {layout.edges.map(({ from, to }) => {
	    // "to" is the earlier step, drawn above the step it feeds.
	    const x1 = to.x + NODE_WIDTH / 2;
	    const y1 = to.y + NODE_HEIGHT;
	    const x2 = from.x + NODE_WIDTH / 2;
	    const middle = (y1 + from.y) / 2;
	    return (
	      <path
	        key={`${from.key}-${to.key}`}
	        d={`M${x1} ${y1} C${x1} ${middle} ${x2} ${middle} ${x2} ${from.y}`}
	        className={to.branch ? 'branch' : ''}
	      />
	    );
	  })}
        {layout.nodes.map((node) => (
          <TreeNode key={node.key} node={node} at={at} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}

function TreeNode({ node, at, onSelect }) {
  const position = { left: node.x, top: node.y, width: NODE_WIDTH, height: NODE_HEIGHT };
  if (node.script) {
    return (
      <div className="node script" style={position}>
        <strong>Script</strong>
        <span>{node.script} statements, left to right</span>
      </div>
    );
  }
  const { step, scan, index } = node;
  const clause = scan ? 'SCAN' : step.clause;
  const current = !scan && index === at;
  return (
    <button
      type="button"
      className={`node ${stepKind(clause)}${index > at ? ' upcoming' : ''}`}
      style={position}
      aria-current={current ? 'step' : undefined}
      onClick={(event) => onSelect(index, event)}
      title={scan ? `Read table ${scan.name}` : step.title}
    >
      <span className="top">
        <span className="badge">{clause.replace('Subquery · ', '↳ ')}</span>
        {!scan && <span className="n">{index + 1}</span>}
      </span>
      <strong>{scan ? scan.name : step.title}</strong>
      <span className="meta">{scan ? `${scan.rows} rows read` : rowSummary(step)}</span>
    </button>
  );
}
