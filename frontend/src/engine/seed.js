/** The sample database every run starts from. Keep it in step with database/setup.sql. */
export function seed() {
  const col = (name, type, o = {}) => ({ name, type, ...o });
  const db = new Map();
  db.set('students', {
    name: 'students',
    cols: [
      col('id', 'INT', { pk: true, nn: true }),
      col('name', 'VARCHAR', { nn: true, size: [40] }),
      col('dept', 'VARCHAR', { size: [10] }),
      col('cgpa', 'DECIMAL'),
      col('age', 'INT'),
    ],
    rows: [
      [1, 'Anika', 'CSE', 3.82, 21],
      [2, 'Babul', 'EEE', 3.1, 23],
      [3, 'Chaity', 'CSE', 3.45, 20],
      [4, 'Dipto', 'BBA', 2.9, 22],
      [5, 'Esha', 'EEE', 3.91, 21],
      [6, 'Farhan', 'CSE', null, 19],
      [7, 'Gazi', 'BBA', 3.6, 24],
    ],
  });
  db.set('enrollments', {
    name: 'enrollments',
    cols: [
      col('id', 'INT', { pk: true, nn: true }),
      col('student_id', 'INT'),
      col('course', 'VARCHAR', { size: [20] }),
      col('marks', 'INT'),
    ],
    rows: [
      [101, 1, 'DBMS', 88],
      [102, 1, 'Networks', 79],
      [103, 2, 'DBMS', 64],
      [104, 3, 'DBMS', 91],
      [105, 5, 'Networks', 85],
      [106, 4, 'Accounting', 72],
    ],
  });
  let id = 0;
  for (const t of db.values()) t.rows = t.rows.map((v) => ({ id: 'r' + ++id, v }));
  return db;
}
/** Deep copy, used for transaction snapshots. */
export const clone = (db) =>
  new Map(
    [...db].map(([k, t]) => [
      k,
      {
        name: t.name,
        cols: t.cols.map((c) => ({ ...c })),
        rows: t.rows.map((r) => ({ id: r.id, v: [...r.v] })),
      },
    ]),
  );
