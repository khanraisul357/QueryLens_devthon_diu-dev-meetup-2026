import { describe, expect, it } from 'vitest';
import { run } from '../src/engine/index.js';
import { DIALECTS } from '../src/engine/dialects.js';
import { getModes } from '../src/data/modes.js';

const finalRows = (sql, dialect) => {
  const { steps, error } = run(sql, dialect);
  expect(error).toBeNull();
  return steps.at(-1).views[0].rows.map((r) => r.v);
};
const message = (sql, dialect) => run(sql, dialect).error?.message;
const mysqlMode = (id) => getModes(DIALECTS[0]).find((m) => m.id === id).sql;

describe.each(DIALECTS)('every mode in $name', (dialect) => {
  it.each(getModes(dialect))('$label', ({ id, sql }) => {
    const { steps, error } = run(sql, dialect.id);
    if (id === 'mistake') expect(error).not.toBeNull();
    else expect(error).toBeNull();
    expect(steps.length + (error ? 1 : 0)).toBeGreaterThan(0);
  });

  it('never throws on truncated input', () => {
    for (const { sql } of getModes(dialect)) {
      for (let i = 0; i <= sql.length; i++) expect(() => run(sql.slice(0, i), dialect.id)).not.toThrow();
    }
  });
});

describe('queries', () => {
  it('runs the full pipeline in logical order', () => {
    expect(run(mysqlMode('select')).steps.map((s) => s.clause)).toEqual([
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
    const { steps } = run(mysqlMode('subquery'));
    const clauses = steps.map((s) => s.clause);
    expect(clauses.indexOf('Subquery · FROM')).toBeLessThan(clauses.lastIndexOf('WHERE'));
    expect(steps.find((s) => s.handoff)).toBeTruthy();
  });
  it('runs a correlated subquery per row', () => {
    const sql = 'SELECT name FROM students s WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = s.id) ORDER BY name';
    expect(finalRows(sql)).toEqual([['Farhan'], ['Gazi']]);
  });
});

describe('database differences', () => {
  it('offers exactly four databases', () => {
    expect(DIALECTS.map((d) => d.id)).toEqual(['mysql', 'postgresql', 'sqlserver', 'sqlite']);
  });
  it('spells row limits differently', () => {
    expect(finalRows('SELECT TOP 2 name FROM students ORDER BY cgpa DESC', 'sqlserver')).toEqual([['Esha'], ['Anika']]);
    expect(finalRows('SELECT name FROM students ORDER BY id FETCH FIRST 1 ROWS ONLY', 'postgresql')).toEqual([['Anika']]);
    expect(message('SELECT TOP 2 name FROM students', 'mysql')).toMatch(/TOP is SQL Server/);
    expect(message('SELECT name FROM students LIMIT 2', 'sqlserver')).toMatch(/does not support LIMIT/);
    expect(message('SELECT name FROM students ORDER BY id FETCH FIRST 1 ROWS ONLY', 'mysql')).toMatch(/does not support FETCH/);
  });
  it('sorts NULL first or last', () => {
    const sql = 'SELECT name FROM students ORDER BY cgpa';
    expect(finalRows(sql, 'mysql')[0]).toEqual(['Farhan']);
    expect(finalRows(sql, 'postgresql').at(-1)).toEqual(['Farhan']);
  });
  it('divides integers and handles zero differently', () => {
    expect(finalRows('SELECT 7 / 2', 'mysql')).toEqual([[3.5]]);
    expect(finalRows('SELECT 7 / 2', 'postgresql')).toEqual([[3]]);
    expect(finalRows('SELECT 7.0 / 2', 'postgresql')).toEqual([[3.5]]);
    expect(finalRows('SELECT 7 / 0', 'sqlite')).toEqual([[null]]);
    expect(message('SELECT 7 / 0', 'postgresql')).toMatch(/Division by zero/);
  });
  it('compares text with or without case', () => {
    const sql = "SELECT name FROM students WHERE name = 'esha'";
    expect(finalRows(sql, 'mysql')).toEqual([['Esha']]);
    expect(finalRows(sql, 'postgresql')).toEqual([]);
  });
  it('reads double quotes as text or as a name', () => {
    const sql = 'SELECT name FROM students WHERE name = "Esha"';
    expect(finalRows(sql, 'mysql')).toEqual([['Esha']]);
    expect(message(sql, 'postgresql')).toMatch(/Unknown column/);
  });
  it('treats text in a MySQL condition as a number', () => {
    expect(finalRows("SELECT 'abc' || 'def'", 'mysql')).toEqual([[false]]);
    expect(finalRows("SELECT 'ab' || 'cd'", 'postgresql')).toEqual([['abcd']]);
  });
  it('allows aliases only where the database does', () => {
    expect(finalRows('SELECT cgpa AS c FROM students WHERE c > 3.9', 'sqlite')).toEqual([[3.91]]);
    const having = 'SELECT dept, COUNT(*) AS n FROM students GROUP BY dept HAVING n > 2';
    expect(finalRows(having, 'mysql')).toEqual([['CSE', 3]]);
    expect(run(having).steps.find((s) => s.clause === 'HAVING').views[0].rows[0].why).toBe('3 > 2 → TRUE');
    expect(message(having, 'postgresql')).toMatch(/does not exist yet/);
  });
  it('commits DDL implicitly in MySQL only', () => {
    const script = 'BEGIN; DELETE FROM students WHERE id = 7; CREATE TABLE x (a INT); ROLLBACK; SELECT COUNT(*) FROM students';
    expect(finalRows(script, 'mysql')).toEqual([[6]]);
    expect(finalRows(script, 'postgresql')).toEqual([[7]]);
  });
  it('uses SQL Server transaction syntax', () => {
    const sql = 'BEGIN TRAN; SAVE TRAN a; DELETE FROM students; ROLLBACK TRAN a; COMMIT; SELECT COUNT(*) FROM students';
    expect(finalRows(sql, 'sqlserver')).toEqual([[7]]);
    expect(message('SAVEPOINT a', 'sqlserver')).toMatch(/SAVEPOINT/);
  });
  it('rejects features a database lacks', () => {
    expect(message('GRANT SELECT ON students TO a', 'sqlite')).toMatch(/no users/);
    expect(message('TRUNCATE TABLE students', 'sqlite')).toMatch(/no TRUNCATE/);
    expect(message('ALTER TABLE students ADD COLUMN x INT', 'sqlserver')).toMatch(/without the word COLUMN/);
    expect(message('CREATE TABLE t (a NVARCHAR(5))', 'mysql')).toMatch(/no data type/);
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
  it('creates, fills and alters a table', () => {
    const sql = "CREATE TABLE t (id INT PRIMARY KEY, n VARCHAR(5) NOT NULL); INSERT INTO t VALUES (1,'a'),(2,'b'); ALTER TABLE t ADD COLUMN x INT DEFAULT 7; SELECT * FROM t";
    expect(finalRows(sql)).toEqual([[1, 'a', 7], [2, 'b', 7]]);
  });
  it('saves nothing when one inserted row is invalid', () => {
    const { steps, error } = run("INSERT INTO students VALUES (8,'H','CSE',3,20),(1,'x','CSE',3,20)");
    expect(error.message).toMatch(/Duplicate/);
    expect(steps.at(-1).db[0].n).toBe(7);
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
  ])('rejects input %#', (sql, expected) => {
    expect(message(sql)).toMatch(expected);
  });
});

describe('MySQL check eligibility', () => {
  it('offers only a single MySQL SELECT', () => {
    expect(run('SELECT 1').verifiable).toMatchObject({ ordered: false, rows: [[1]] });
    expect(run('SELECT 1', 'postgresql').verifiable).toBeNull();
    expect(run('SELECT 1; SELECT 2').verifiable).toBeNull();
    expect(run('DROP TABLE students').verifiable).toBeNull();
  });
});
