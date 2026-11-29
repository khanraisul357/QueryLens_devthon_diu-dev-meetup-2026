/** Starting points for the editor, as [label, sql] pairs. */
export const EXAMPLES = [
  [
    'SELECT: the full pipeline',
    `SELECT dept, COUNT(*) AS total, AVG(cgpa) AS avg_cgpa
FROM students
WHERE age >= 20
GROUP BY dept
HAVING COUNT(*) >= 2
ORDER BY avg_cgpa DESC
LIMIT 2;`,
  ],
  [
    'JOIN two tables',
    `SELECT s.name, e.course, e.marks
FROM students s
LEFT JOIN enrollments e ON e.student_id = s.id
WHERE e.marks > 75 OR e.marks IS NULL
ORDER BY e.marks DESC;`,
  ],
  [
    'Subquery',
    `SELECT name, cgpa
FROM students
WHERE cgpa > (SELECT AVG(cgpa) FROM students)
ORDER BY cgpa DESC;`,
  ],
  [
    'DDL and DML: build a table',
    `CREATE TABLE courses (
  code VARCHAR(10) PRIMARY KEY,
  title VARCHAR(40) NOT NULL,
  credit INT
);
INSERT INTO courses VALUES
  ('CSE311', 'DBMS', 3),
  ('CSE312', 'DBMS Lab', 1);
ALTER TABLE courses ADD COLUMN seats INT DEFAULT 40;
UPDATE courses SET seats = seats + 5 WHERE credit = 3;`,
  ],
  [
    'TCL: undo with ROLLBACK',
    `BEGIN;
UPDATE students SET cgpa = 4.00 WHERE name = 'Babul';
SAVEPOINT before_delete;
DELETE FROM students WHERE dept = 'BBA';
ROLLBACK TO before_delete;
COMMIT;`,
  ],
  [
    'DCL: GRANT and REVOKE',
    `GRANT SELECT, UPDATE ON students TO rahim;
REVOKE UPDATE ON students FROM rahim;`,
  ],
  [
    'Common mistake: alias in WHERE',
    `SELECT name, cgpa * 25 AS percent
FROM students
WHERE percent > 80;`,
  ],
];
