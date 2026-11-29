/** Ready-made scripts for the Mode menu, written in each database's own syntax. */
const pipeline = (top, tail) => `SELECT ${top}dept, COUNT(*) AS total, AVG(cgpa) AS avg_cgpa
FROM students
WHERE age >= 20
GROUP BY dept
HAVING COUNT(*) >= 2
ORDER BY avg_cgpa DESC${tail};`;

function select(d) {
  if (d.top) return pipeline('TOP 2 ', '');
  return pipeline('', d.limit ? '\nLIMIT 2' : '\nFETCH FIRST 2 ROWS ONLY');
}

const JOIN = `SELECT s.name, e.course, e.marks
FROM students s
LEFT JOIN enrollments e ON e.student_id = s.id
WHERE e.marks > 75 OR e.marks IS NULL
ORDER BY e.marks DESC;`;

const SUBQUERY = `SELECT name, cgpa
FROM students
WHERE cgpa > (SELECT AVG(cgpa) FROM students)
ORDER BY cgpa DESC;`;

function ddl(d) {
  const add = d.addColumnKeyword ? 'ADD COLUMN' : 'ADD';
  return `CREATE TABLE courses_2026 (
  code VARCHAR(10) PRIMARY KEY,
  title VARCHAR(40) NOT NULL,
  credit INT
);
INSERT INTO courses_2026 VALUES
  ('CSE311', 'DBMS', 3),
  ('CSE312', 'DBMS Lab', 1);
ALTER TABLE courses_2026 ${add} seats INT DEFAULT 40;
UPDATE courses_2026 SET seats = seats + 5 WHERE credit = 3;`;
}

function tcl(d) {
  const update = "UPDATE students SET cgpa = 4.00 WHERE name = 'Babul';";
  const remove = "DELETE FROM students WHERE dept = 'BBA';";
  if (d.transactions === 'tsql') {
    return `BEGIN TRANSACTION;
${update}
SAVE TRANSACTION before_delete;
${remove}
ROLLBACK TRANSACTION before_delete;
COMMIT;`;
  }
  return `BEGIN;
${update}
SAVEPOINT before_delete;
${remove}
ROLLBACK TO SAVEPOINT before_delete;
COMMIT;`;
}

const DCL = `GRANT SELECT, UPDATE ON students TO rahim;
REVOKE UPDATE ON students FROM rahim;`;

const ALIAS_MISTAKE = `SELECT name, cgpa * 25 AS percent
FROM students
WHERE percent > 80;`;

// SQLite accepts an alias in WHERE, so it gets a different lesson.
const AGGREGATE_MISTAKE = `SELECT dept
FROM students
WHERE COUNT(*) > 2
GROUP BY dept;`;

export function getModes(d) {
  const mode = (id, label, sql) => ({ id, label, sql });
  return [
    mode('select', 'SELECT: the full pipeline', select(d)),
    mode('join', 'JOIN two tables', JOIN),
    mode('subquery', 'Subquery', SUBQUERY),
    mode('ddl', 'DDL and DML: build a table', ddl(d)),
    mode('tcl', 'TCL: undo with ROLLBACK', tcl(d)),
    ...(d.grants ? [mode('dcl', 'DCL: GRANT and REVOKE', DCL)] : []),
    d.aliasInWhere
      ? mode('mistake', 'Common mistake: COUNT in WHERE', AGGREGATE_MISTAKE)
      : mode('mistake', 'Common mistake: alias in WHERE', ALIAS_MISTAKE),
  ];
}
