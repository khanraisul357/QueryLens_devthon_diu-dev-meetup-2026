/**
 * Turns the ordered steps into a plan tree. The last operation of a statement is on top,
 * and the data sources that run first are the leaves, as in a database query plan.
 */
export const NODE_WIDTH = 190;
export const NODE_HEIGHT = 74;
const GAP_X = 18;
const GAP_Y = 34;

function statementTree(entries) {
  const tips = []; // the newest node at each subquery depth
  for (const { step, index } of entries) {
    const depth = step.depth || 0;
    const node = { key: `s${index}`, index, step, children: [] };
    if (tips[depth]) node.children.push(tips[depth]);
    // A finished subquery hangs under the step that receives its result.
    if (tips[depth + 1]) {
      node.children.push({ ...tips[depth + 1], branch: true });
      tips.length = depth + 1;
    }
    if (step.source) {
      node.children.push({ key: `scan${index}`, index, scan: step.source, children: [] });
    }
    tips[depth] = node;
  }
  // After an error inside a subquery, deeper chains may still be unattached.
  const [root, ...loose] = tips.filter(Boolean);
  loose.forEach((node) => root.children.push({ ...node, branch: true }));
  return root || tips.find(Boolean);
}

export function buildTree(steps) {
  const statements = new Map();
  steps.forEach((step, index) => {
    const key = step.stmtNo ?? 'end';
    if (!statements.has(key)) statements.set(key, []);
    statements.get(key).push({ step, index });
  });
  const roots = [...statements.values()].map(statementTree).filter(Boolean);
  if (roots.length < 2) return roots[0] || null;
  return { key: 'script', script: roots.length, children: roots };
}

/** Positions the tree: leaves take the next free column and parents are centred above them. */
export function layoutTree(root) {
  const nodes = [];
  const edges = [];
  let column = 0;
  let deepest = 0;
  function place(node, depth) {
    deepest = Math.max(deepest, depth);
    const children = (node.children || []).map((child) => place(child, depth + 1));
    const x = children.length
      ? (children[0].x + children[children.length - 1].x) / 2
      : column++ * (NODE_WIDTH + GAP_X);
    const placed = { ...node, x, y: depth * (NODE_HEIGHT + GAP_Y) };
    nodes.push(placed);
    children.forEach((child) => edges.push({ from: placed, to: child }));
    return placed;
  }
    if (root) place(root, 0);
    const height = (deepest + 1) * (NODE_HEIGHT + GAP_Y) - GAP_Y;
    // Flip vertically so that execution reads from top to bottom.
    for (const node of nodes) node.y = height - NODE_HEIGHT - node.y;
    return { nodes, edges, width: Math.max(1, column) * (NODE_WIDTH + GAP_X) - GAP_X, height };
  }
