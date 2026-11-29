/** DDL, DML, DCL and TCL statements. Each handler records the steps a learner should see. */
import { SqlError } from './errors.js';
import { ev, explain, show, truth, lc } from './expression.js';
import { clone } from './seed.js';
import { runQuery } from './query.js';
import { view } from './view.js';

const ALL_PRIVILEGES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
const verdict = (result) => (result === null ? 'UNKNOWN' : result ? 'TRUE' : 'FALSE');

const tableView = (table, rows, extra = {}) =>
  view(
    table.name,
    table.cols.map((c) => ({ label: c.name })),
    rows || table.rows,
    {
      types: table.cols.map(
        (c) =>
          c.type +
          (c.size ? `(${c.size})` : '') +
          (c.pk ? ' PK' : c.nn ? ' NOT NULL' : c.uq ? ' UNIQUE' : ''),
      ),
      ...extra,
    },
  );
const allTables = (session) => [...session.db.values()].map((t) => tableView(t));
const say = (session, clause, title, detail, views, span) =>
  session.push({ clause, title, detail, views, span });
const evalContext = (session, cols = [], v = [], phase = 'this statement') => ({
  cols,
  v,
  phase,
  dialect: session.dialect,
  run: (q, outer) => runQuery(session, q, { outer }),
});

/** MySQL commits an open transaction before DDL and DCL statements. */
function implicitCommit(session, statement) {
  if (!session.tx || !session.dialect.ddlCommits) return;
  session.tx = null;
  say(
    session,
    'COMMIT',
    'Automatic commit first',
    `In ${session.dialect.name} this kind of statement commits the open transaction before it runs.`,
    [],
    statement.span,
  );
}

const NUMERIC_TYPE = /INT|DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|BIT/;

/** Converts a value to the column's type, or explains why it does not fit. */
function coerce(session, value, col, pos) {
  const { dialect } = session;
  if (value === null) {
    if (col.nn) throw new SqlError(`Column "${col.name}" cannot be NULL.`, 'Give it a value.', pos);
    return null;
  }
  // SQLite stores whatever it is given; the column type is only a preference.
  if (dialect.looseTypes) {
    const number = Number(value);
    return NUMERIC_TYPE.test(col.type) && String(value).trim() !== '' && !Number.isNaN(number)
      ? number
      : value;
  }
  if (NUMERIC_TYPE.test(col.type)) {
    const number = Number(value);
    if (String(value).trim() === '' || Number.isNaN(number)) {
      throw new SqlError(`${show(value)} is not a number, but "${col.name}" is ${col.type}.`, '', pos);
    }
    return /INT/.test(col.type) ? Math.round(number) : number;
  }
  if (col.type === 'BOOLEAN') return Number(value) ? 1 : 0;
  if (/DATE|TIMESTAMP/.test(col.type)) {
    const day = String(value).slice(0, 10);
    const valid =
      /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      !Number.isNaN(Date.parse(day)) &&
      new Date(day).toISOString().startsWith(day);
    if (!valid) throw new SqlError(`${show(value)} is not a valid date.`, "Use 'YYYY-MM-DD'.", pos);
  }
  const text = String(value);
  if (col.size && text.length > col.size[0])
    throw new SqlError(`"${text}" is longer than ${col.type}(${col.size[0]}).`, '', pos);
  return text;
}

function assertUnique(session, table, rows, pos) {
  const primary = table.cols.flatMap((c, i) => (c.pk ? [i] : []));
  const keys = [...(primary.length ? [primary] : []), ...table.cols.flatMap((c, i) => (c.uq ? [[i]] : []))];
  for (const key of keys) {
    const seen = new Set();
    for (const row of rows) {
      if (key.some((i) => row.v[i] === null)) continue;
      const text = JSON.stringify(key.map((i) => row.v[i]));
      const id = session.dialect.caseInsensitive ? text.toLowerCase() : text;
      if (seen.has(id)) {
        const values = key.map((i) => show(row.v[i])).join(', ');
        const names = key.map((i) => table.cols[i].name).join(', ');
        throw new SqlError(
          `Duplicate value ${values} for ${names}.`,
          'Primary key and UNIQUE values must differ in every row. This statement saves nothing.',
          pos,
        );
      }
      seen.add(id);
    }
  }
}

function columnIndex(table, name, pos) {
  const index = table.cols.findIndex((c) => lc(c.name) === lc(name));
  if (index < 0) throw new SqlError(`Table ${table.name} has no column "${name}".`, '', pos);
  return index;
}

function select(session, s) {
  const result = runQuery(session, s, { trace: true });
  const n = result.rows.length;
  say(
    session,
    'RESULT',
    'Final result',
    `The query returns ${n} row${n === 1 ? '' : 's'}.`,
    [view('result', result.cols, result.rows)],
    s.span,
  );
  session.result = { columns: result.cols.map((c) => c.label), rows: result.rows.map((r) => r.v) };
}

function create(session, s) {
  if (session.db.has(lc(s.table))) {
    if (!s.ine)
      throw new SqlError(
        `Table "${s.table}" already exists.`,
        'Pick another name, or DROP it first.',
        s.span[0],
      );
    say(
      session,
      'CREATE TABLE',
      'Table already exists',
      'IF NOT EXISTS means nothing happens.',
      [tableView(session.table(s.table))],
      s.span,
    );
    return;
  }
  if (!s.cols.length)
    throw new SqlError('A table needs at least one column.', '', s.span[0]);
  const names = s.cols.map((c) => lc(c.name));
  const repeated = names.find((n, i) => names.indexOf(n) !== i);
  if (repeated) throw new SqlError(`Column "${repeated}" is listed twice.`, '', s.span[0]);
  if (s.cols.filter((c) => c.pk).length > 1 || (s.pks.length && s.cols.some((c) => c.pk))) {
    throw new SqlError(
      'A table can have only one PRIMARY KEY.',
      'For a combined key write PRIMARY KEY (a, b).',
      s.span[0],
    );
  }
  const columns = s.cols.map((c) => ({ ...c }));
  for (const key of s.pks) {
    const col = columns.find((c) => lc(c.name) === lc(key));
    if (!col) throw new SqlError(`PRIMARY KEY names an unknown column "${key}".`, '', s.span[0]);
    col.pk = col.nn = true;
  }
  implicitCommit(session, s);
  const table = { name: s.table, cols: [], rows: [] };
  session.db.set(lc(s.table), table);
  say(
    session,
    'CREATE TABLE',
    `Create the table ${s.table}`,
    'The database registers a new, empty table.',
    [tableView(table)],
    s.span,
  );
  for (const col of columns) {
    table.cols.push(col);
    const role = col.pk
      ? '. As the primary key it identifies each row'
      : col.nn
        ? ' and cannot be empty'
        : '';
    say(
      session,
      'COLUMN',
      `Add column ${col.name}`,
      `It stores ${col.type} values${role}.`,
      [tableView(table, null, { fresh: table.cols.length - 1 })],
      col.span,
    );
  }
}

function alter(session, s) {
  let table = session.table(s.table, s.span[0]);
  if (s.add) {
    const col = s.add;
    if (table.cols.some((c) => lc(c.name) === lc(col.name)))
      throw new SqlError(`Column "${col.name}" already exists.`, '', col.span[0]);
    if (col.pk && table.cols.some((c) => c.pk))
      throw new SqlError('This table already has a primary key.', '', col.span[0]);
    const fallback = col.def ? coerce(session, ev(col.def, evalContext(session)), col, col.span[0]) : null;
    if (col.nn && fallback === null && table.rows.length) {
      throw new SqlError(
        `Existing rows would have no value for NOT NULL column "${col.name}".`,
        'Add a DEFAULT value.',
        col.span[0],
      );
    }
    const rows = table.rows.map((r) => ({ id: r.id, v: [...r.v, fallback] }));
    assertUnique(session, { cols: [...table.cols, col] }, rows, col.span[0]);
    implicitCommit(session, s);
    table = session.table(s.table);
    table.cols.push({ ...col });
    table.rows = rows;
    say(
      session,
      'ALTER TABLE',
      `Add column ${col.name}`,
      `Every existing row gets ${show(fallback)} in the new column.`,
      [tableView(table, null, { fresh: table.cols.length - 1 })],
      s.span,
    );
    return;
  }
  const index = columnIndex(table, s.drop, s.span[0]);
  if (table.cols.length === 1)
    throw new SqlError('You cannot drop the only column.', 'Use DROP TABLE.', s.span[0]);
  implicitCommit(session, s);
  table = session.table(s.table);
  say(
    session,
    'ALTER TABLE',
    `Mark column ${s.drop} for removal`,
    'The column and all its values will be deleted.',
    [tableView(table, null, { doomed: index })],
    s.span,
  );
  table.cols.splice(index, 1);
  table.rows.forEach((r) => r.v.splice(index, 1));
  say(
    session,
    'ALTER TABLE',
    'Column removed',
    'The table now has the new shape.',
    [tableView(table)],
    s.span,
  );
}

function dropOrTruncate(session, s) {
  const dropping = s.t === 'drop';
  const clause = dropping ? 'DROP TABLE' : 'TRUNCATE';
  if (s.ie && !session.db.has(lc(s.table))) {
    say(session, clause, 'Nothing to drop', 'IF EXISTS means no error is raised.', [], s.span);
    return;
  }
  session.table(s.table, s.span[0]);
  implicitCommit(session, s);
  const table = session.table(s.table);
  const doomed = table.rows.map((r) => ({ ...r, state: 'drop', why: 'Removed' }));
  const detail = dropping
    ? 'DROP removes the data and the table structure.'
    : 'TRUNCATE removes every row but keeps the structure. It takes no WHERE.';
  say(session, clause, `Mark ${table.rows.length} rows`, detail, [tableView(table, doomed)], s.span);
  if (dropping) {
    session.db.delete(lc(s.table));
    say(session, clause, `Table ${table.name} is gone`, 'It no longer appears in the database.', [], s.span);
  } else {
    table.rows = [];
    say(
      session,
      clause,
      'Empty table',
      'The columns remain, ready for new rows.',
      [tableView(table)],
      s.span,
    );
  }
}

function insert(session, s) {
  const table = session.table(s.table, s.span[0]);
  // A node id is generated by the database, so it is not part of the default column list.
  const defaults = table.cols.map((c) => c.name).filter((n) => n !== '$node_id');
  const targets = (s.cols || defaults).map((n) => columnIndex(table, n, s.span[0]));
  if (new Set(targets).size !== targets.length)
    throw new SqlError('A column is listed twice.', '', s.span[0]);
  say(
    session,
    'INSERT INTO',
    `Open table ${table.name}`,
    `Rows waiting to be added: ${s.rows.length}.`,
    [tableView(table)],
    s.span,
  );

  // Rows are collected first and saved together, so one bad row saves nothing.
  const added = [];
  for (const row of s.rows) {
    if (row.v.length !== targets.length) {
      throw new SqlError(
        `Expected ${targets.length} values, but this row has ${row.v.length}.`,
        'Match the values to the column list.',
        row.span[0],
      );
    }
    const values = table.cols.map((col, i) => {
      const position = targets.indexOf(i);
      const expr = position >= 0 ? row.v[position] : col.def;
      if (col.name === '$node_id') return `${table.name}/${session.newRowId()}`;
      return coerce(session, expr ? ev(expr, evalContext(session)) : null, col, row.span[0]);
    });
    const fresh = { id: session.newRowId(), v: values };
    assertUnique(session, table, [...table.rows, ...added, fresh], row.span[0]);
    added.push(fresh);
    const preview = added.map((r) => ({
      ...r,
      state: r === fresh ? 'new' : '',
      why: r === fresh ? 'New row' : '',
    }));
    say(
      session,
      'VALUES',
      'Check the row, then add it',
      'Data types, NOT NULL and keys all pass.',
      [tableView(table, [...table.rows, ...preview])],
      row.span,
    );
  }
  table.rows.push(...added);
}

function updateOrDelete(session, s) {
  const table = session.table(s.table, s.span[0]);
  const cols = table.cols.map((c) => ({ t: table.name, n: c.name, ty: c.type }));
  const updating = s.t === 'update';
  const verb = updating ? 'UPDATE' : 'DELETE';
  say(
    session,
    verb,
    `Open table ${table.name}`,
    `All ${table.rows.length} rows are candidates.`,
    [tableView(table)],
    s.span,
  );

  const marked = table.rows.map((r) => {
    const c = evalContext(session, cols, r.v, 'WHERE');
    const result = s.where ? truth(ev(s.where, c)) : true;
    const why = s.where ? `${explain(s.where, c, session.src)} → ${verdict(result)}` : 'No WHERE';
    return { ...r, result, state: result ? 'keep' : '', why };
  });
  const hits = marked.filter((r) => r.result).length;
  const action = updating ? 'changed' : 'deleted';
  const detail = s.where
    ? `Only TRUE rows will be ${action}.`
    : `There is no WHERE, so every row will be ${action}.`;
  say(
    session,
    s.where ? 'WHERE' : verb,
    `${hits} row${hits === 1 ? '' : 's'} selected`,
    detail,
    [tableView(table, marked)],
    s.whereSpan || s.span,
  );

  if (!updating) {
    table.rows = marked.filter((r) => !r.result).map((r) => ({ id: r.id, v: r.v }));
    say(
      session,
      'DELETE',
      'Rows removed',
      `Rows remaining: ${table.rows.length}.`,
      [tableView(table)],
      s.span,
    );
    return;
  }
  const assignments = s.set.map((a) => [columnIndex(table, a.c, s.setSpan[0]), a.e]);
  const next = marked.map((row) => {
    if (!row.result) return { id: row.id, v: row.v };
    const values = [...row.v];
    const old = {};
    // MySQL applies assignments left to right. Other databases read the old row.
    const source = session.dialect.transactions === 'mysql' ? values : row.v;
    for (const [i, expr] of assignments) {
      old[i] = row.v[i];
      values[i] = coerce(
        session,
        ev(expr, evalContext(session, cols, source, 'SET')),
        table.cols[i],
        s.setSpan[0],
      );
    }
    return { id: row.id, v: values, old, state: 'new', why: 'Updated' };
  });
  assertUnique(session, table, next, s.setSpan[0]);
  table.rows = next.map((r) => ({ id: r.id, v: r.v }));
  say(
    session,
    'SET',
    'Write the new values',
    'Changed cells show the old value crossed out.',
    [tableView(table, next)],
    s.setSpan,
  );
}

/** A copy of everything a rollback must restore. */
const snapshot = (session) => ({ db: clone(session.db), grants: [...session.grants] });
function restore(session, saved) {
  session.db = clone(saved.db);
  session.grants = [...saved.grants];
}
const openTransaction = (session) => {
  session.tx = { base: snapshot(session), points: [] };
};

function begin(session, s) {
  const { dialect, tx } = session;
  if (tx && dialect.transactions === 'mysql') {
    session.tx = null;
    say(
      session,
      'COMMIT',
      'Automatic commit first',
      `Starting a new transaction commits the old one in ${dialect.name}.`,
      [],
      s.span,
    );
  } else if (tx && dialect.id === 'postgresql') {
    say(
      session,
      'BEGIN',
      'A transaction is already open',
      'PostgreSQL warns and carries on with the same transaction.',
      [],
      s.span,
    );
    return;
  } else if (tx) {
    throw new SqlError('A transaction is already open.', 'COMMIT or ROLLBACK it first.', s.span[0]);
  }
  openTransaction(session);
  say(
    session,
    'BEGIN',
    'Start a transaction',
    'Changes from here are provisional. They become permanent only after COMMIT.',
    allTables(session),
    s.span,
  );
}

function savepoint(session, s) {
  if (!session.tx && session.dialect.transactions === 'sqlite') openTransaction(session);
  const { tx } = session;
  if (!tx) {
    say(
      session,
      'SAVEPOINT',
      'No open transaction',
      'A savepoint only works after BEGIN, so nothing is remembered.',
      [],
      s.span,
    );
    return;
  }
  tx.points = tx.points.filter((p) => lc(p.name) !== lc(s.name));
  tx.points.push({ name: s.name, saved: snapshot(session) });
  say(
    session,
    'SAVEPOINT',
    `Bookmark "${s.name}"`,
    'You can return to this exact state later.',
    allTables(session),
    s.span,
  );
}

function commit(session, s) {
  const open = !!session.tx;
  session.tx = null;
  const title = open ? 'Make changes permanent' : 'Nothing to commit';
  const detail = open
    ? 'Savepoints are discarded. ROLLBACK can no longer undo this work.'
    : 'No transaction is open, so there is nothing waiting to be saved.';
  say(session, 'COMMIT', title, detail, allTables(session), s.span);
}

function rollback(session, s) {
  const { tx } = session;
  if (!tx) {
    if (s.to) throw new SqlError(`Savepoint "${s.to}" does not exist.`, 'No transaction is open.', s.span[0]);
    say(
      session,
      'ROLLBACK',
      'Nothing to undo',
      'There is no open transaction. Earlier statements were already saved.',
      [],
      s.span,
    );
    return;
  }
  if (s.to) {
    const i = tx.points.findIndex((p) => lc(p.name) === lc(s.to));
    if (i < 0) {
      const saved = tx.points.map((p) => p.name).join(', ') || 'none';
      throw new SqlError(`Savepoint "${s.to}" does not exist.`, `Saved: ${saved}.`, s.span[0]);
    }
    restore(session, tx.points[i].saved);
    tx.points = tx.points.slice(0, i + 1);
  } else {
    restore(session, tx.base);
    session.tx = null;
  }
  const title = s.to ? `Return to "${s.to}"` : 'Undo the whole transaction';
  const detail = s.to
    ? 'Work done after the savepoint is gone. The transaction stays open.'
    : 'The database is back to how it was when the transaction started.';
  say(session, 'ROLLBACK', title, detail, allTables(session), s.span);
}

function grant(session, s) {
  const table = session.table(s.table, s.span[0]);
  implicitCommit(session, s);
  const wanted = s.privs.includes('ALL') ? ALL_PRIVILEGES : s.privs;
  const keyOf = (g) => g.join('|');
  const keys = wanted.map((p) => [s.user, table.name, p]);
  const marked = new Set(keys.map(keyOf));
  const privilegeView = (state) =>
    view(
      'privileges',
      ['user', 'table', 'privilege'].map((n) => ({ n })),
      session.grants.map((g) => ({
        id: keyOf(g),
        v: g,
        state: marked.has(keyOf(g)) ? state : '',
        why: marked.has(keyOf(g)) ? (state === 'new' ? 'Granted' : 'Revoked') : '',
      })),
    );

  if (s.grant) {
    for (const g of keys) if (!session.grants.some((x) => keyOf(x) === keyOf(g))) session.grants.push(g);
    say(
      session,
      'GRANT',
      `Give ${s.user} permission`,
      `${s.user} may now ${wanted.join(', ')} on ${table.name}. The data itself does not change.`,
      [privilegeView('new')],
      s.span,
    );
    return;
  }
  const found = session.grants.some((g) => marked.has(keyOf(g)));
  const title = found ? `Take permission from ${s.user}` : 'Nothing to revoke';
  const detail = found ? 'The marked privileges are removed.' : `${s.user} did not have this privilege.`;
  say(session, 'REVOKE', title, detail, [privilegeView('drop')], s.span);
  session.grants = session.grants.filter((g) => !marked.has(keyOf(g)));
}

export const handlers = {
  select,
  create,
  alter,
  insert,
  begin,
  savepoint,
  commit,
  rollback,
  grant,
  drop: dropOrTruncate,
  truncate: dropOrTruncate,
  update: updateOrDelete,
  delete: updateOrDelete,
};
