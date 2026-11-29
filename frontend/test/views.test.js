import { describe, expect, it } from 'vitest';
import { run } from '../src/engine/index.js';
import { DIALECTS } from '../src/engine/dialects.js';
import { getModes } from '../src/data/modes.js';
import { buildScript } from '../src/utils/script.js';
import { buildTree, layoutTree, NODE_WIDTH } from '../src/utils/tree.js';

const flatten = (node) => [node, ...node.children.flatMap(flatten)];
const stepsOf = (sql, dialect = 'mysql') => buildScript(sql, dialect, run).steps;

describe('execution tree', () => {
  const scripts = DIALECTS.flatMap((d) => getModes(d).map((m) => [`${d.id} ${m.id}`, m.sql, d.id]));

  it.each(scripts)('places every step once without overlap: %s', (_, sql, dialect) => {
    const steps = stepsOf(sql, dialect);
    const { nodes } = layoutTree(buildTree(steps));
    const placed = nodes.filter((n) => n.step && !n.scan).map((n) => n.index);
    expect(placed.sort((a, b) => a - b)).toEqual(steps.map((_, i) => i));
    for (const a of nodes) {
      for (const b of nodes) {
        if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(NODE_WIDTH);
      }
    }
  });

  it('puts the result on top and branches at a join', () => {
    const root = buildTree(stepsOf('SELECT * FROM students s JOIN enrollments e ON e.student_id = s.id'));
    expect(root.step.clause).toBe('RESULT');
    const join = flatten(root).find((n) => n.step?.clause === 'JOIN');
    expect(join.children.map((c) => (c.scan ? 'SCAN' : c.step.clause))).toEqual(['FROM', 'SCAN']);
  });

  it('hangs a nested subquery on a dashed branch', () => {
    const sql = 'SELECT name FROM students WHERE id IN (SELECT student_id FROM enrollments WHERE marks > (SELECT AVG(marks) FROM enrollments))';
    const nodes = flatten(buildTree(stepsOf(sql)));
    expect(nodes.filter((n) => n.branch).length).toBe(2);
  });

  it('keeps every step when a subquery fails halfway', () => {
    const steps = stepsOf('SELECT name FROM students WHERE age > (SELECT age FROM students)');
    const nodes = flatten(buildTree(steps)).filter((n) => n.step && !n.scan);
    expect(nodes.length).toBe(steps.length);
  });
});
