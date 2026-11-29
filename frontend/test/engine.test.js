import { describe, expect, it } from 'vitest';
import { run } from '../src/engine/index.js';
import { EXAMPLES } from '../src/data/examples.js';

const finalRows = (sql) => {
  const { steps, error } = run(sql);
  expect(error).toBeNull();
  return steps.at(-1).views[0].rows.map((r) => r.v);
};

describe('queries', () => {
  it('runs the full pipeline in logical order', () => {
    const { steps } = run(EXAMPLES[0][1]);
    expect(steps.map((s) => s.clause)).toEqual([
      'FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY', 'LIMIT', 'RESULT',
    ]);
  });
  it('explains why a row was removed', () => {
    const where = run('SELECT * FROM students WHERE age >= 20').steps[1];
    expect(where.views[0].rows[5].why).toBe('19 >= 20 → FALSE');
  });
  it('follows three-valued logic', () => {
    expect(finalRows('SELECT name FROM students WHERE cgpa NOT IN (3.82, NULL)')).toEqual([]);
  });
  it('shows an uncorrelated subquery before the clause that uses it', () => {
    const clauses = run(EXAMPLES[2][1]).steps.map((s) => s.clause);
    expect(clauses.indexOf('Subquery · FROM')).toBeLessThan(clauses.lastIndexOf('WHERE'));
  });
  it('runs a correlated subquery per row', () => {
    const sql = 'SELECT name FROM students s WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = s.id) ORDER BY name';
    expect(finalRows(sql)).toEqual([['Farhan'], ['Gazi']]);
  });
  it('supports TOP', () => {
    expect(finalRows('SELECT TOP 2 name FROM students ORDER BY cgpa DESC')).toEqual([['Esha'], ['Anika']]);
  });
  it('treats double quotes as text, as MySQL does', () => {
    expect(finalRows('SELECT name FROM students WHERE name = "Esha"')).toEqual([['Esha']]);
  });
});

describe('changes and transactions', () => {
  const count = (script) => finalRows(`${script}; SELECT COUNT(*), MAX(age) FROM students`)[0];

  it('rolls back a whole transaction', () => {
    expect(count('BEGIN; DELETE FROM students; ROLLBACK')).toEqual([7, 24]);
  });
  it('rolls back to a savepoint and commits the rest', () => {
    const script = 'BEGIN; UPDATE students SET age = 99 WHERE id = 1; SAVEPOINT a; DELETE FROM students; ROLLBACK TO a; COMMIT';
    expect(count(script)).toEqual([7, 99]);
  });
  it('commits implicitly on DDL', () => {
    expect(count('BEGIN; DELETE FROM students WHERE id = 7; CREATE TABLE x (a INT); ROLLBACK')).toEqual([6, 23]);
  });
  it('creates, fills and alters a table', () => {
    const sql = "CREATE TABLE t (id INT PRIMARY KEY, n VARCHAR(5) NOT NULL); INSERT INTO t VALUES (1,'a'),(2,'b'); ALTER TABLE t ADD COLUMN x INT DEFAULT 7; SELECT * FROM t";
    expect(finalRows(sql)).toEqual([[1, 'a', 7], [2, 'b', 7]]);
  });
  it('saves nothing when one inserted row is invalid', () => {
    const { steps, error } = run("INSERT INTO students VALUES (8,'H','CSE',3,20),(1,'x','CSE',3,20)");
    expect(error.message).toMatch(/Duplicate/);
    expect(steps.at(-1).db[0].n).toBe(7);
  });
  it('grants, revokes, drops and truncates', () => {
    for (const sql of ['GRANT SELECT, INSERT ON students TO rahim; REVOKE INSERT ON students FROM rahim', 'DROP TABLE students', 'TRUNCATE TABLE students']) {
      expect(run(sql).error).toBeNull();
    }
  });
  it('does not let one run affect the next', () => {
    run('DROP TABLE students');
    expect(finalRows('SELECT COUNT(*) FROM students')).toEqual([[7]]);
  });
});

describe('errors a learner can act on', () => {
  it.each([
    ['SELECT dept AS d FROM students WHERE d = 1', /does not exist yet/],
    ['SELECT name FROM students WHERE COUNT(*) > 1', /cannot be used in WHERE/],
    ['SELECT name, COUNT(*) FROM students GROUP BY dept', /many values/],
    ['SELECT dept FROM students GROUP BY dept ORDER BY age', /many values/],
    ['SELECT * FROM nope', /does not exist/],
    ["SELECT 'abc", /closing quote/],
    ['SELECT id FROM students s JOIN enrollments e ON 1 = 1', /ambiguous/],
    ['SELEC * FROM students', /cannot visualize/],
    ['', /no SQL/],
    [`SELECT ${'('.repeat(500)}1`, /nested|complex/],
    ['UPDATE students SET id = 1', /Duplicate/],
    ['SELECT 1;'.repeat(200), /too many steps/],
    ['x'.repeat(5001), /longer than/],
  ])('rejects input %#: %s', (sql, message) => {
    expect(run(sql).error?.message).toMatch(message);
  });

  it('never throws on truncated input', () => {
    for (const [, sql] of EXAMPLES) {
      for (let i = 0; i <= sql.length; i++) expect(() => run(sql.slice(0, i))).not.toThrow();
    }
  });
});

describe('MySQL check eligibility', () => {
  it('offers only a single MySQL-style SELECT', () => {
    expect(run('SELECT 1').verifiable).toMatchObject({ ordered: false, rows: [[1]] });
    expect(run('SELECT TOP 1 * FROM students').verifiable).toBeNull();
    expect(run('SELECT 1; SELECT 2').verifiable).toBeNull();
    expect(run('DROP TABLE students').verifiable).toBeNull();
  });
});
