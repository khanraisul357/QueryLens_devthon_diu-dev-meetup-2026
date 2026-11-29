/**
 * Runs one SELECT in SQL's logical order and records a step after each clause.
 * Each stage is a small function that takes the current rows and returns new ones.
 */
import { SqlError } from './errors.js';
import { ev, explain, findCol, truth, cmp, lc } from './expression.js';
import { view } from './view.js';

const MAX_JOIN_PAIRS = 20000;
const MAX_ROWS = 200;
const CHILD_KEYS = ['l', 'r', 'a', 'b', 'lo', 'hi'];
const children = (e) => [...CHILD_KEYS.map((k) => e[k]), ...(e.items || [])].filter(Boolean);
const hasAggregate = (e) => !!e && (e.t === 'agg' || children(e).some(hasAggregate));
const verdict = (result) => (result === null ? 'UNKNOWN' : result ? 'TRUE' : 'FALSE');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function runQuery(session, q, { outer = null, trace = false, prefix = '' } = {}) {
  const cache = new Map();
  const state = {
    session,
    q,
    outer,
    trace,
    prefix,
    cache,
    src: session.src,
    cols: [],
    dialect: session.dialect,
    aliases: new Set(q.items.filter((i) => i.alias).map((i) => lc(i.alias))),
    aliasMap: new Map(q.items.filter((i) => i.alias).map((i) => [lc(i.alias), i.e])),
    runSub: (sub, context) => cache.get(sub) || runQuery(session, sub, { outer: context }),
  };

  let rows = fromStage(state);
  for (const join of q.joins) rows = joinStage(state, rows, join);
  rows = whereStage(state, rows);

  const grouped = !!q.group || q.items.some((i) => hasAggregate(i.e)) || hasAggregate(q.having);
  // A "unit" becomes exactly one output row: either a single row or a whole group.
  let units = grouped ? groupStage(state, rows) : rows.map((r) => ({ id: r.id, v: r.v }));
  units = havingStage(state, units);

  let { columns, output } = selectStage(state, units, grouped);
  output = distinctStage(state, columns, output);
  output = orderStage(state, columns, output);
  output = limitStage(state, columns, output);
  return { cols: columns, rows: output.map((r) => ({ id: r.id, v: r.v })) };
}

function record(state, clause, title, detail, table, span, extra) {
  if (!state.trace) return;
  const { q, prefix } = state;
  state.session.push({
    clause: prefix + clause,
    depth: prefix.split('Subquery').length - 1,
    ...extra,
    title,
    detail,
    views: [table],
    span: span || q.clauses[clause] || q.span,
  });
}

/** Everything the evaluator needs to resolve names for one row or group. */
function context(state, unit, phase, extra) {
  return {
    cols: state.cols,
    v: unit.v,
    group: unit.group,
    outer: state.outer,
    run: state.runSub,
    aliases: state.aliases,
    dialect: state.dialect,
    phase,
    ...extra,
  };
}

function load(state, ref) {
  const table = state.session.table(ref.name, ref.span[0]);
  const cols = table.cols.map((c) => ({ t: ref.alias, n: c.name, ty: c.type }));
  return { table, cols, rows: table.rows };
}

function fromStage(state) {
  if (!state.q.from) return [{ id: 'one', v: [] }];
  const { table, cols, rows } = load(state, state.q.from);
  state.cols = cols;
  record(
    state,
    'FROM',
    `Read table ${table.name}`,
    `The query starts here. All ${plural(rows.length, 'row')} are available before anything is filtered.`,
    view(table.name, cols, rows),
  );
  return rows.map((r) => ({ id: r.id, v: r.v }));
}

function joinStage(state, rows, join) {
  const right = load(state, join.ref);
  if (state.cols.some((c) => lc(c.t) === lc(join.ref.alias))) {
    throw new SqlError(
      `The name "${join.ref.alias}" is used twice.`,
      'Give each copy of the table its own alias.',
      join.ref.span[0],
    );
  }
  if (rows.length * right.rows.length > MAX_JOIN_PAIRS) {
    throw new SqlError(
      'This join compares too many row pairs to visualize.',
      'Use smaller tables.',
      join.span[0],
    );
  }
  const cols = [...state.cols, ...right.cols];
  const emptyLeft = state.cols.map(() => null);
  const emptyRight = right.cols.map(() => null);
  const matched = [];
  const lost = [];
  const usedRight = new Set();

  for (const l of rows) {
    let found = false;
    for (const r of right.rows) {
      const v = [...l.v, ...r.v];
      const onContext = {
        cols,
        v,
        outer: state.outer,
        run: state.runSub,
        dialect: state.dialect,
        phase: 'ON',
      };
      if (!join.on || truth(ev(join.on, onContext))) {
        found = true;
        usedRight.add(r.id);
        matched.push({ id: `${l.id}+${r.id}`, v });
      }
    }
    if (found) continue;
    const padded = { id: l.id, v: [...l.v, ...emptyRight] };
    if (join.type === 'LEFT' || join.type === 'FULL')
      matched.push({ ...padded, state: 'new', why: 'No match, kept with NULLs' });
    else if (join.type !== 'CROSS') lost.push({ ...padded, state: 'drop', why: 'No matching row' });
  }
  if (join.type === 'RIGHT' || join.type === 'FULL') {
    for (const r of right.rows.filter((row) => !usedRight.has(row.id))) {
      matched.push({ id: r.id, v: [...emptyLeft, ...r.v], state: 'new', why: 'No match, kept with NULLs' });
    }
  }
  if (matched.length > MAX_ROWS) {
    throw new SqlError(
      `The join produced ${matched.length} rows.`,
      `QueryLens shows up to ${MAX_ROWS}.`,
      join.span[0],
    );
  }

  const unpartnered = lost.length ? ` ${plural(lost.length, 'left row')} found no partner.` : '';
  const detail = join.on
    ? `Each pair of rows is tested against the ON condition. ${plural(matched.length, 'row')} come out.${unpartnered}`
    : `Every row is paired with every row of ${right.table.name}.`;
  const labelled = cols.map((c) => ({ label: `${c.t}.${c.n}` }));
  record(
    state,
    'JOIN',
    `${join.type} JOIN with ${right.table.name}`,
    detail,
    view('joined rows', labelled, [...matched, ...lost]),
    join.span,
    { source: { name: right.table.name, rows: right.rows.length } },
  );
  state.cols = cols;
  return matched.map((r) => ({ id: r.id, v: r.v }));
}

/** Shows how each subquery inside an expression feeds the clause that needs it. */
function showSubqueries(state, expr, clause, rows) {
  if (!expr) return;
  if (expr.q) {
    let result = null;
    try {
      result = runQuery(state.session, expr.q);
    } catch (error) {
      // "Unknown column" on its own means the subquery refers to the outer row.
      if (!/^Unknown column/.test(error.message)) throw error;
    }
    if (result) {
      runQuery(state.session, expr.q, { trace: state.trace, prefix: `${state.prefix}Subquery · ` });
      state.cache.set(expr.q, result);
      record(
        state,
        clause,
        `Hand the subquery result to ${clause}`,
        `The inner query ran once. ${clause} now uses its ${plural(result.rows.length, 'row')}.`,
        view('subquery result', result.cols, result.rows),
        expr.q.span,
        { handoff: true },
      );
    } else {
      record(
        state,
        clause,
        'Correlated subquery',
        'This inner query uses a column from the outer row, so it runs again for every outer row.',
        view('outer rows', state.cols, rows),
        expr.q.span,
      );
    }
  }
  children(expr).forEach((child) => showSubqueries(state, child, clause, rows));
}

function whereStage(state, rows) {
  const { where } = state.q;
  if (!where) return rows;
  const alias = state.dialect.aliasInWhere ? { aliasMap: state.aliasMap } : undefined;
  showSubqueries(state, where, 'WHERE', rows);
  // With no rows there is nothing to test, but unknown columns must still be reported.
  if (!rows.length) ev(where, context(state, { v: null }, 'WHERE', alias));
  const tested = rows.map((r) => {
    const c = context(state, r, 'WHERE', alias);
    const result = truth(ev(where, c));
    return {
      ...r,
      result,
      state: result ? 'keep' : 'drop',
      why: `${explain(where, c, state.src)} → ${verdict(result)}`,
    };
  });
  const kept = tested.filter((r) => r.result);
  record(
    state,
    'WHERE',
    'Test every row',
    `${kept.length} of ${plural(rows.length, 'row')} are TRUE and stay. FALSE and UNKNOWN rows are removed.`,
    view('filtering', state.cols, tested),
  );
  return kept.map((r) => ({ id: r.id, v: r.v }));
}

/** Replaces a SELECT alias or column position in GROUP BY / HAVING with its expression. */
function resolveAlias(state, e) {
  if (!e || typeof e !== 'object') return e;
  if (e.t === 'col' && !e.tb && findCol(state.cols, e) < 0) {
    const item = state.q.items.find((i) => i.alias && lc(i.alias) === lc(e.n));
    if (item) return item.e;
  }
  const copy = { ...e };
  for (const key of CHILD_KEYS) if (copy[key]) copy[key] = resolveAlias(state, copy[key]);
  return copy;
}

/** Rejects columns that have many values inside a group, unless the database tolerates it. */
function assertGrouped(state, expr) {
  if (!expr || expr.t === 'agg' || state.dialect.looseGrouping) return;
  const text = (e) => lc(state.src.slice(...e.span));
  if (state.keys.some((k) => text(k) === text(expr))) return;
  if (expr.t === 'col') {
    const index = findCol(state.cols, expr);
    const keyIndexes = state.keys.filter((k) => k.t === 'col').map((k) => findCol(state.cols, k));
    if (index >= 0 && !keyIndexes.includes(index)) {
      throw new SqlError(
        `Column "${expr.n}" has many values inside one group.`,
        'Add it to GROUP BY, or wrap it in COUNT, SUM, AVG, MIN or MAX.',
        expr.span[0],
      );
    }
  }
  children(expr).forEach((child) => assertGrouped(state, child));
}

function groupStage(state, rows) {
  const { q } = state;
  state.keys = (q.group || []).map((g) => {
    if (g.t === 'lit' && q.items[g.v - 1]?.e) return q.items[g.v - 1].e;
    return g.t === 'col' && state.dialect.aliasInGroupBy ? resolveAlias(state, g) : g;
  });
  for (const item of q.items) {
    if (item.star)
      throw new SqlError(
        'SELECT * does not work with grouped rows.',
        'Name the grouped columns and aggregates.',
        item.span[0],
      );
    assertGrouped(state, item.e);
  }
  assertGrouped(state, q.having);

  const buckets = new Map();
  for (const row of rows) {
    const values = state.keys.map((key) => {
      const value = ev(key, context(state, row, 'GROUP BY'));
      return typeof value === 'string' && state.dialect.caseInsensitive ? lc(value) : value;
    });
    const bucket = JSON.stringify(values);
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket).push(row);
  }
  // Aggregates without GROUP BY still return one row, even for an empty table.
  if (!q.group && !buckets.size) buckets.set('[]', []);

  const units = [...buckets.values()].map((members, gi) => ({
    id: `g${members[0]?.id ?? gi}`,
    gi,
    members,
    v: members[0]?.v || null,
    group: members.map((r) => r.v),
  }));
  if (q.group) {
    const names = state.keys.map((k) => state.src.slice(...k.span)).join(', ');
    const bucketed = units.flatMap((u) => u.members.map((r) => ({ ...r, group: u.gi })));
    record(
      state,
      'GROUP BY',
      `Collect rows into ${plural(units.length, 'group')}`,
      `Rows with the same ${names} go into one bucket. Each bucket will become one result row.`,
      view('groups', state.cols, bucketed),
    );
  }
  return units;
}

function havingStage(state, units) {
  const { q, src } = state;
  if (!q.having) return units;
  showSubqueries(state, q.having, 'HAVING', units);
  const condition = q.having;
  const alias = state.dialect.aliasInHaving ? { aliasMap: state.aliasMap } : undefined;
  const keys = state.keys || [];
  const tested = units.map((unit) => {
    const c = context(state, unit, 'HAVING', alias);
    const result = truth(ev(condition, c));
    const size = unit.members ? unit.members.length : 1;
    const row = {
      id: unit.id,
      v: [...keys.map((k) => ev(k, c)), size],
      state: result ? 'keep' : 'drop',
      why: `${explain(condition, c, src)} → ${verdict(result)}`,
    };
    return { unit, result, row };
  });
  const labels = [
    ...(q.group || []).map((g) => ({ label: src.slice(...g.span) })),
    { label: 'rows in group' },
  ];
  const passing = tested.filter((t) => t.result);
  record(
    state,
    'HAVING',
    'Test every group',
    `HAVING filters whole groups, after grouping. ${passing.length} of ${plural(units.length, 'group')} stay.`,
    view(
      'group filter',
      labels,
      tested.map((t) => t.row),
    ),
  );
  return passing.map((t) => t.unit);
}

function selectStage(state, units, grouped) {
  const { q } = state;
  const picks = [];
  for (const item of q.items) {
    if (!item.star) {
      picks.push({ label: item.label, e: item.e });
      continue;
    }
    if (!q.from) throw new SqlError('SELECT * needs a FROM clause.', '', item.span[0]);
    const before = picks.length;
    state.cols.forEach((c, index) => {
      if ((!item.tb || lc(c.t) === lc(item.tb))) picks.push({ label: c.n, index });
    });
    if (picks.length === before) throw new SqlError(`Unknown table "${item.tb}".`, '', item.span[0]);
  }
  q.items.forEach((item) => showSubqueries(state, item.e, 'SELECT', units));
  const noAliases = { aliases: null };
  if (!units.length) {
    const nothing = { v: null, group: grouped ? [] : undefined };
    q.items.forEach((item) => item.e && ev(item.e, context(state, nothing, 'SELECT', noAliases)));
  }
  const output = units.map((unit) => ({
    id: unit.id,
    unit,
    v: picks.map((p) => (p.e ? ev(p.e, context(state, unit, 'SELECT', noAliases)) : unit.v[p.index])),
  }));
  const columns = picks.map((p) => ({
    label: p.label,
    n: p.label,
    ty: p.e ? undefined : state.cols[p.index].ty,
  }));
  record(
    state,
    'SELECT',
    q.group ? 'Build one row per group' : grouped ? 'Build one summary row' : 'Pick the columns',
    `Only now are the output columns produced: ${columns.map((c) => c.label).join(', ')}.`,
    view('selected', columns, output),
  );
  state.grouped = grouped;
  return { columns, output };
}

function distinctStage(state, columns, output) {
  if (!state.q.distinct) return output;
  const seen = new Set();
  const tested = output.map((row) => {
    const text = JSON.stringify(row.v);
    const key = state.dialect.caseInsensitive ? text.toLowerCase() : text;
    const duplicate = seen.has(key);
    seen.add(key);
    return {
      ...row,
      duplicate,
      state: duplicate ? 'drop' : 'keep',
      why: duplicate ? 'Duplicate' : 'First time seen',
    };
  });
  const removed = tested.filter((r) => r.duplicate).length;
  record(
    state,
    'DISTINCT',
    'Remove duplicate rows',
    `${plural(removed, 'duplicate row')} removed.`,
    view('distinct', columns, tested),
    state.q.clauses.SELECT,
  );
  return tested.filter((r) => !r.duplicate);
}

function orderStage(state, columns, output) {
  const { q, src } = state;
  if (!q.order) return output;
  const readers = q.order.map(({ e }) => {
    if (e.t === 'lit' && typeof e.v === 'number') {
      if (!columns[e.v - 1])
        throw new SqlError(`ORDER BY ${e.v} points past the last column.`, '', e.span[0]);
      return (row) => row.v[e.v - 1];
    }
    if (e.t === 'col' && !e.tb) {
      const index = columns.findIndex((c) => lc(c.label) === lc(e.n));
      if (index >= 0) return (row) => row.v[index];
    }
    const isSelected = q.items.some((i) => i.e && lc(src.slice(...i.e.span)) === lc(src.slice(...e.span)));
    if (state.grouped && !isSelected) assertGrouped({ ...state, keys: state.keys || [] }, e);
    return (row) => ev(e, context(state, row.unit, 'ORDER BY', { aliases: null }));
  });
  const keyed = output.map((row) => ({ row, keys: readers.map((read) => read(row)) }));
  keyed.sort((a, b) => {
    for (let i = 0; i < readers.length; i++) {
      const x = a.keys[i];
      const y = b.keys[i];
      // Databases disagree on whether NULL sorts as the smallest or the largest value.
      const nullRank = state.dialect.nullsFirst ? -1 : 1;
      const diff =
        x === null
          ? y === null
            ? 0
            : nullRank
          : y === null
            ? -nullRank
            : cmp(x, y, state.dialect.caseInsensitive);
      if (diff) return q.order[i].desc ? -diff : diff;
    }
    return 0;
  });
  const sorted = keyed.map((k) => k.row);
  const description = q.order
    .map((o) => `${src.slice(...o.e.span)} (${o.desc ? 'high to low' : 'low to high'})`)
    .join(', then ');
  const hasNull = keyed.some((k) => k.keys.includes(null));
  const nulls = hasNull
    ? ` ${state.dialect.name} treats NULL as the ${state.dialect.nullsFirst ? 'smallest' : 'largest'} value.`
    : '';
  record(
    state,
    'ORDER BY',
    'Sort the rows',
    `Sorted by ${description}.${nulls}`,
    view('sorted', columns, sorted),
  );
  return sorted;
}

function limitStage(state, columns, output) {
  const { q } = state;
  const name = q.limitName;
  if (!name) return output;
  const offset = q.offset || 0;
  const count = q.limit ?? Infinity;
  const tested = output.map((row, i) => {
    const kept = i >= offset && i < offset + count;
    const why = kept ? 'Inside the window' : i < offset ? 'Skipped by OFFSET' : 'Past the limit';
    return { ...row, kept, state: kept ? 'keep' : 'drop', why };
  });
  const skipped = offset ? `, after skipping ${offset}` : '';
  const title = count === Infinity ? `Skip ${plural(offset, 'row')}` : `Keep ${plural(count, 'row')}`;
  record(
    state,
    name,
    title,
    `${name} cuts the list last${skipped}.`,
    view('limit', columns, tested),
    q.clauses[name],
  );
  return tested.filter((r) => r.kept);
}
