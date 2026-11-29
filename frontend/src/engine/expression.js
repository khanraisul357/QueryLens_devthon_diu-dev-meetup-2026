/** Expression evaluation with SQL three-valued logic (TRUE, FALSE, UNKNOWN). */
import { SqlError } from './errors.js';

export const show = (v) =>
  v === null
    ? 'NULL'
    : typeof v === 'string'
      ? `'${v}'`
      : typeof v === 'boolean'
        ? v
          ? 'TRUE'
          : 'FALSE'
        : String(v);
export const cmp = (a, b, ignoreCase = true) => {
  if (typeof a === 'number' || typeof b === 'number') {
    const x = Number(a),
      y = Number(b);
    if (!Number.isNaN(x) && !Number.isNaN(y)) return x < y ? -1 : x > y ? 1 : 0;
  }
  const fold = (v) => (ignoreCase ? String(v).toLowerCase() : String(v));
  const x = fold(a),
    y = fold(b);
  return x < y ? -1 : x > y ? 1 : 0;
};
/** In a condition, text counts as the number it starts with, so 'abc' is FALSE. */
export const truth = (v) => {
  if (v === null) return null;
  return typeof v === 'string' ? !!parseFloat(v) : !!v;
};
const neg = (v, n) => (v === null ? null : n ? !v : v);
export const lc = (s) => s.toLowerCase();

export function findCol(cols, e) {
  const hits = [];
  cols.forEach((c, i) => {
    if (lc(c.n) === lc(e.n) && (!e.tb || lc(c.t || '') === lc(e.tb))) hits.push(i);
  });
  if (hits.length > 1)
    throw new SqlError(
      `Column "${e.n}" is ambiguous.`,
      `More than one table has it. Write ${cols[hits[0]].t}.${e.n} or ${cols[hits[1]].t}.${e.n}.`,
      e.span[0],
    );
  return hits.length ? hits[0] : -1;
}
export function ev(e, c) {
  // c: {cols, v, group, outer, run, phase, aliases, aliasMap, dialect}
  const { dialect } = c;
  const compare = (a, b) => cmp(a, b, dialect.caseInsensitive);
  switch (e.t) {
    case 'lit':
      return e.v;
    case 'col': {
      for (let s = c; s; s = s.outer) {
        const i = findCol(s.cols, e);
        if (i >= 0) return s.v ? s.v[i] : null;
        // Some databases let this clause use a name created in SELECT.
        const aliased = !e.tb && s.aliasMap?.get(lc(e.n));
        if (aliased) return ev(aliased, { ...s, aliasMap: null });
      }
      const label = (e.tb ? e.tb + '.' : '') + e.n;
      if (c.aliases && c.aliases.has(lc(e.n)))
        throw new SqlError(
          `"${e.n}" does not exist yet when ${c.phase} runs.`,
          `It is a name created by SELECT, and SELECT runs after ${c.phase}. Repeat the original expression here.`,
          e.span[0],
        );
      throw new SqlError(
        `Unknown column "${label}".`,
        `Available here: ${c.cols.map((x) => x.n).join(', ') || 'none'}. Text values need 'single quotes'.`,
        e.span[0],
      );
    }
    case 'agg': {
      if (!c.group)
        throw new SqlError(
          `${e.fn}() cannot be used in ${c.phase || 'this clause'}.`,
          c.phase === 'WHERE' || c.phase === 'ON'
            ? 'WHERE checks one row at a time, before groups exist. Move this condition to HAVING.'
            : 'Aggregate functions summarise a group of rows.',
          e.span[0],
        );
      if (!e.arg) return c.group.length;
      let a = c.group
        .map((v) =>
          ev(e.arg, { cols: c.cols, v, outer: c.outer, run: c.run, dialect, phase: 'another aggregate' }),
        )
        .filter((v) => v !== null);
      if (e.distinct)
        a = [...new Map(a.map((v) => [dialect.caseInsensitive ? lc(String(v)) : v, v])).values()];
      if (e.fn === 'COUNT') return a.length;
      if (!a.length) return null;
      if (e.fn === 'MIN') return a.reduce((m, v) => (compare(v, m) < 0 ? v : m));
      if (e.fn === 'MAX') return a.reduce((m, v) => (compare(v, m) > 0 ? v : m));
      const sum = a.reduce((s, v) => s + Number(v), 0);
      if (e.fn === 'SUM') return round(sum);
      return dialect.integerAverage && isInteger(e.arg, c)
        ? Math.trunc(sum / a.length)
        : round(sum / a.length);
    }
    case 'not': {
      const v = truth(ev(e.a, c));
      return v === null ? null : !v;
    }
    case 'isnull':
      return (ev(e.a, c) === null) !== e.neg;
    case 'like': {
      const a = ev(e.a, c),
        b = ev(e.b, c);
      if (a === null || b === null) return null;
      const fold = (v) => (dialect.likeInsensitive ? lc(String(v)) : String(v));
      return neg(likeMatch(fold(a), fold(b)), e.neg);
    }
    case 'between': {
      const a = ev(e.a, c),
        l = ev(e.lo, c),
        h = ev(e.hi, c);
      if (a === null || l === null || h === null) return null;
      return neg(compare(a, l) >= 0 && compare(a, h) <= 0, e.neg);
    }
    case 'in': {
      const a = ev(e.a, c);
      const vals = e.q ? single(c.run(e.q, c), e) : e.items.map((x) => ev(x, c));
      if (!vals.length) return e.neg;
      if (a === null) return null;
      if (vals.some((v) => v !== null && compare(a, v) === 0)) return !e.neg;
      return vals.includes(null) ? null : e.neg;
    }
    case 'exists':
      return c.run(e.q, c).rows.length > 0;
    case 'sub': {
      const v = single(c.run(e.q, c), e);
      if (v.length > 1)
        throw new SqlError(
          'This subquery returned more than one row.',
          'A comparison like = or > needs one value. Use IN, or add an aggregate.',
          e.span[0],
        );
      return v.length ? v[0] : null;
    }
    case 'bin': {
      if (e.op === 'AND' || e.op === 'OR') {
        const a = truth(ev(e.l, c)),
          b = truth(ev(e.r, c)),
          w = e.op === 'OR';
        if (a === w || b === w) return w;
        if (a === null || b === null) return null;
        return !w;
      }
      const a = ev(e.l, c),
        b = ev(e.r, c);
      if (a === null || b === null) return null;
      const isText = (v) => typeof v === 'string' && Number.isNaN(Number(v));
      if (e.op === '||' || (e.op === '+' && dialect.concatPlus && (isText(a) || isText(b))))
        return `${a}${b}`;
      if (['+', '-', '*', '/', '%'].includes(e.op)) {
        const x = Number(a),
          y = Number(b);
        if (Number.isNaN(x) || Number.isNaN(y))
          throw new SqlError('Arithmetic needs numbers.', '', e.span[0]);
        if ((e.op === '/' || e.op === '%') && y === 0) {
          if (dialect.divideByZeroIsNull) return null;
          throw new SqlError(
            'Division by zero.',
            `${dialect.name} stops the statement. MySQL and SQLite would return NULL.`,
            e.span[0],
          );
        }
        if (e.op === '/' && dialect.integerDivision && isInteger(e.l, c) && isInteger(e.r, c))
          return Math.trunc(x / y);
        return round(
          e.op === '+' ? x + y : e.op === '-' ? x - y : e.op === '*' ? x * y : e.op === '/' ? x / y : x % y,
        );
      }
      const d = compare(a, b);
      return {
        '=': d === 0,
        '<>': d !== 0,
        '!=': d !== 0,
        '<': d < 0,
        '>': d > 0,
        '<=': d <= 0,
        '>=': d >= 0,
      }[e.op];
    }
  }
}
const round = (n) => Math.round(n * 10000) / 10000;

/** Whether an expression has a whole-number type, which decides how some databases divide. */
function isInteger(e, c) {
  if (e.t === 'lit') return Number.isInteger(e.v) && !e.decimal;
  if (e.t === 'agg')
    return e.fn === 'COUNT' || ((e.fn !== 'AVG' || c.dialect.integerAverage) && isInteger(e.arg, c));
  if (e.t === 'bin')
    return ['+', '-', '*', '/', '%'].includes(e.op) && isInteger(e.l, c) && isInteger(e.r, c);
  if (e.t !== 'col') return false;
  for (let s = c; s; s = s.outer) {
    const i = findCol(s.cols, e);
    if (i >= 0) return /INT|BIT/.test(s.cols[i].ty || '');
  }
  return false;
}

function likeMatch(s, p) {
  let i = 0,
    j = 0,
    star = -1,
    m = 0;
  while (i < s.length) {
    if (j < p.length && p[j] !== '%' && (p[j] === '_' || p[j] === s[i])) {
      i++;
      j++;
    } else if (p[j] === '%') {
      star = j++;
      m = i;
    } else if (star >= 0) {
      j = star + 1;
      i = ++m;
    } else return false;
  }
  while (p[j] === '%') j++;
  return j === p.length;
}
function single(r, e) {
  if (r.cols.length !== 1)
    throw new SqlError(
      'This subquery must return exactly one column.',
      'Select a single column inside the brackets.',
      e.span[0],
    );
  return r.rows.map((x) => x.v[0]);
}

/* explain a condition with the row's values filled in */
export function explain(e, c, src) {
  const reps = [];
  (function walk(x) {
    if (!x || typeof x !== 'object') return;
    if (x.t === 'col' || x.t === 'agg') {
      reps.push([x.span, show(ev(x, c))]);
      return;
    }
    if (x.t === 'sub') {
      reps.push([x.span, show(ev(x, c))]);
      return;
    }
    if (x.t === 'exists') {
      reps.push([x.span, ev(x, c) ? 'EXISTS (a row)' : 'EXISTS (no rows)']);
      return;
    }
    if (x.t === 'in' && x.q) {
      walk(x.a);
      const v = single(c.run(x.q, c), x).map(show);
      reps.push([
        [x.q.span[0], x.q.span[1]],
        v.slice(0, 6).join(', ') + (v.length > 6 ? ', …' : '') || 'empty',
      ]);
      return;
    }
    for (const k of ['l', 'r', 'a', 'b', 'lo', 'hi']) walk(x[k]);
    if (x.items) x.items.forEach(walk);
  })(e);
  let out = '',
    at = e.span[0];
  for (const [[s, en], t] of reps.sort((a, b) => a[0][0] - b[0][0])) {
    out += src.slice(at, s) + t;
    at = en;
  }
  return (out + src.slice(at, e.span[1])).replace(/\s+/g, ' ');
}
