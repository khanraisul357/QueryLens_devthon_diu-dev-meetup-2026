import { SqlError } from './errors.js';

export const AGGREGATES = ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'];
const RESERVED = new Set(
  'SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT OFFSET JOIN INNER LEFT RIGHT FULL CROSS OUTER ON AS AND OR NOT IN IS NULL LIKE BETWEEN EXISTS DISTINCT TOP ASC DESC SET VALUES UNION INTO TO'.split(
    ' ',
  ),
);

/** Recursive-descent parser: tokens in, a list of statement trees out. */
export function createParser(toks, src) {
  let p = 0,
    depth = 0;
  const peek = (o = 0) => toks[p + o];
  const is = (w, o = 0) => {
    const t = toks[p + o];
    return !!t && (t.u === w || (t.k === 'op' && t.v === w));
  };
  const eat = (w) => (is(w) ? toks[p++] : null);
  const fail = (what) => {
    const t = peek();
    throw new SqlError(
      t
        ? `Expected ${what}, but found "${src.slice(t.s, t.e)}".`
        : `Expected ${what}, but the statement ended.`,
      'Compare your statement with one of the examples.',
      t ? t.s : src.length,
    );
  };
  const need = (w) => eat(w) || fail(`"${w}"`);
  const name = (what = 'a name') => {
    const t = peek();
    if (!t || t.k !== 'id' || (!t.q && RESERVED.has(t.u))) fail(what);
    p++;
    return t.v;
  };
  const span = (from) => [toks[from].s, toks[p - 1].e];
  const list = (f) => {
    const a = [f()];
    while (eat(',')) a.push(f());
    return a;
  };
  const node = (from, o) => Object.assign(o, { span: span(from) });

  function expr() {
    if (++depth > 60)
      throw new SqlError('This expression is nested too deeply to visualize.', 'Simplify the brackets.');
    const r = or();
    depth--;
    return r;
  }
  function or() {
    const f = p;
    let l = and();
    while (eat('OR')) l = node(f, { t: 'bin', op: 'OR', l, r: and() });
    return l;
  }
  function and() {
    const f = p;
    let l = not();
    while (eat('AND')) l = node(f, { t: 'bin', op: 'AND', l, r: not() });
    return l;
  }
  function not() {
    const f = p;
    if (eat('NOT')) return node(f, { t: 'not', a: not() });
    return pred();
  }
  function pred() {
    const f = p;
    const l = add();
    for (const op of ['=', '<>', '!=', '<=', '>=', '<', '>'])
      if (eat(op)) return node(f, { t: 'bin', op, l, r: add() });
    if (eat('IS')) {
      const neg = !!eat('NOT');
      need('NULL');
      return node(f, { t: 'isnull', a: l, neg });
    }
    const neg = !!eat('NOT');
    if (eat('LIKE')) return node(f, { t: 'like', a: l, b: add(), neg });
    if (eat('BETWEEN')) {
      const lo = add();
      need('AND');
      return node(f, { t: 'between', a: l, lo, hi: add(), neg });
    }
    if (eat('IN')) {
      need('(');
      if (is('SELECT')) {
        const q = sub();
        need(')');
        return node(f, { t: 'in', a: l, q, neg });
      }
      const items = list(expr);
      need(')');
      return node(f, { t: 'in', a: l, items, neg });
    }
    if (neg) fail('LIKE, BETWEEN or IN after NOT');
    return l;
  }
  function add() {
    const f = p;
    let l = mul();
    while (is('+') || is('-')) {
      const op = toks[p++].v;
      l = node(f, { t: 'bin', op, l, r: mul() });
    }
    return l;
  }
  function mul() {
    const f = p;
    let l = prim();
    while (is('*') || is('/') || is('%')) {
      const op = toks[p++].v;
      l = node(f, { t: 'bin', op, l, r: prim() });
    }
    return l;
  }
  function sub() {
    const q = select();
    return q;
  }
  function prim() {
    const f = p,
      t = peek();
    if (!t) fail('a value');
    if (t.k === 'num' || t.k === 'str') {
      p++;
      return node(f, { t: 'lit', v: t.v });
    }
    if (eat('NULL')) return node(f, { t: 'lit', v: null });
    if (eat('-')) return node(f, { t: 'bin', op: '-', l: { t: 'lit', v: 0, span: [t.s, t.s] }, r: prim() });
    if (eat('EXISTS')) {
      need('(');
      const q = sub();
      need(')');
      return node(f, { t: 'exists', q });
    }
    if (eat('(')) {
      if (is('SELECT')) {
        const q = sub();
        need(')');
        return node(f, { t: 'sub', q });
      }
      const e = expr();
      need(')');
      return e;
    }
    if (t.k === 'id' && is('(', 1)) {
      if (!AGGREGATES.includes(t.u))
        throw new SqlError(
          `The function ${t.v}() is not supported yet.`,
          `Supported functions: ${AGGREGATES.join(', ')}.`,
          t.s,
        );
      p += 2;
      let arg = null,
        distinct = false;
      if (!(t.u === 'COUNT' && eat('*'))) {
        distinct = !!eat('DISTINCT');
        arg = expr();
      }
      need(')');
      return node(f, { t: 'agg', fn: t.u, arg, distinct });
    }
    let n = name('a column or value'),
      tb = null;
    if (eat('.')) {
      tb = n;
      n = name('a column name');
    }
    return node(f, { t: 'col', tb, n });
  }
  function alias() {
    if (eat('AS')) return name('an alias');
    const t = peek();
    if (t && t.k === 'id' && (t.q || !RESERVED.has(t.u))) {
      p++;
      return t.v;
    }
    return null;
  }
  function tableRef() {
    const f = p;
    const n = name('a table name');
    return node(f, { name: n, alias: alias() || n });
  }

  function select() {
    const f = p;
    need('SELECT');
    const q = { t: 'select', joins: [], clauses: {} };
    const clause = (key, from) => (q.clauses[key] = span(from));
    let s = p;
    q.distinct = !!eat('DISTINCT');
    if (eat('TOP')) {
      const par = eat('(');
      const t = peek();
      if (!t || t.k !== 'num') fail('a number after TOP');
      p++;
      if (par) need(')');
      q.limit = t.v;
      q.top = true;
    }
    q.items = list(() => {
      const a = p;
      if (eat('*')) return node(a, { star: true });
      if (peek() && peek().k === 'id' && is('.', 1) && is('*', 2)) {
        const tb = toks[p].v;
        p += 3;
        return node(a, { star: true, tb });
      }
      const e = expr();
      const al = alias();
      return node(a, { e, alias: al, label: al || (e.t === 'col' ? e.n : src.slice(e.span[0], e.span[1])) });
    });
    clause('SELECT', f);
    if (eat('FROM')) {
      s = p - 1;
      q.from = tableRef();
      clause('FROM', s);
      for (;;) {
        s = p;
        let type = null;
        if (eat(',')) type = 'CROSS';
        else if (eat('JOIN')) type = 'INNER';
        else if (is('INNER') || is('LEFT') || is('RIGHT') || is('CROSS')) {
          type = toks[p++].u;
          eat('OUTER');
          need('JOIN');
        } else if (is('FULL'))
          throw new SqlError('MySQL has no FULL OUTER JOIN.', 'Use LEFT JOIN or RIGHT JOIN.', peek().s);
        else if (is('NATURAL'))
          throw new SqlError(
            'NATURAL JOIN is not supported yet.',
            'Write the condition with JOIN ... ON.',
            peek().s,
          );
        else break;
        const ref = tableRef();
        let on = null;
        if (type !== 'CROSS') {
          need('ON');
          on = expr();
        }
        q.joins.push({ type, ref, on, span: span(s) });
      }
    }
    s = p;
    if (eat('WHERE')) {
      q.where = expr();
      clause('WHERE', s);
    }
    s = p;
    if (eat('GROUP')) {
      need('BY');
      q.group = list(expr);
      clause('GROUP BY', s);
    }
    s = p;
    if (eat('HAVING')) {
      q.having = expr();
      clause('HAVING', s);
    }
    s = p;
    if (eat('ORDER')) {
      need('BY');
      q.order = list(() => {
        const e = expr();
        const desc = !!eat('DESC');
        if (!desc) eat('ASC');
        return { e, desc };
      });
      clause('ORDER BY', s);
    }
    s = p;
    if (eat('LIMIT')) {
      const num = () => {
        const t = peek();
        if (!t || t.k !== 'num' || !Number.isInteger(t.v)) fail('a whole number');
        p++;
        return t.v;
      };
      let a = num();
      if (eat(',')) {
        q.offset = a;
        a = num();
      } else if (eat('OFFSET')) q.offset = num();
      q.limit = a;
      clause('LIMIT', s);
    }
    if (q.top) q.clauses.TOP = q.clauses.SELECT;
    if (is('UNION'))
      throw new SqlError('UNION is not supported yet.', 'Run each SELECT on its own.', peek().s);
    return node(f, q);
  }

  function colDef() {
    const f = p;
    const n = name('a column name');
    const type = name('a data type').toUpperCase();
    let size = null;
    if (eat('(')) {
      const a = list(() => {
        const t = peek();
        if (!t || t.k !== 'num') fail('a size');
        p++;
        return t.v;
      });
      size = a;
      need(')');
    }
    const c = { name: n, type, size };
    if (
      !/^(INT|INTEGER|SMALLINT|BIGINT|TINYINT|DECIMAL|NUMERIC|FLOAT|DOUBLE|VARCHAR|CHAR|TEXT|DATE|DATETIME|TIMESTAMP|BOOLEAN)$/.test(
        type,
      )
    )
      throw new SqlError(
        `Unknown data type "${type}".`,
        'Try INT, DECIMAL, VARCHAR(50), TEXT or DATE.',
        toks[f].s,
      );
    for (;;) {
      if (eat('PRIMARY')) {
        need('KEY');
        c.pk = c.nn = true;
      } else if (eat('NOT')) {
        need('NULL');
        c.nn = true;
      } else if (eat('NULL')) {
      } else if (eat('UNIQUE')) c.uq = true;
      else if (eat('DEFAULT')) c.def = prim();
      else break;
    }
    return node(f, c);
  }

  function statement() {
    const f = p,
      t = peek();
    let s;
    if (is('SELECT')) s = select();
    else if (eat('CREATE')) {
      if (!eat('TABLE')) throw new SqlError('Only CREATE TABLE is supported yet.', '', t.s);
      s = { t: 'create' };
      if (eat('IF')) {
        need('NOT');
        need('EXISTS');
        s.ine = true;
      }
      s.table = name('a table name');
      need('(');
      s.cols = [];
      s.pks = [];
      list(() => {
        if (eat('PRIMARY')) {
          need('KEY');
          need('(');
          s.pks.push(...list(() => name()));
          need(')');
        } else if (is('FOREIGN') || is('CONSTRAINT') || is('CHECK'))
          throw new SqlError('Table constraints other than PRIMARY KEY are not supported yet.', '', peek().s);
        else s.cols.push(colDef());
      });
      need(')');
    } else if (eat('ALTER')) {
      need('TABLE');
      s = { t: 'alter', table: name() };
      if (eat('ADD')) {
        eat('COLUMN');
        s.add = colDef();
      } else if (eat('DROP')) {
        eat('COLUMN');
        s.drop = name('a column name');
      } else fail('ADD or DROP');
    } else if (eat('DROP')) {
      need('TABLE');
      s = { t: 'drop' };
      if (eat('IF')) {
        need('EXISTS');
        s.ie = true;
      }
      s.table = name('a table name');
    } else if (eat('TRUNCATE')) {
      eat('TABLE');
      s = { t: 'truncate', table: name('a table name') };
    } else if (eat('INSERT')) {
      need('INTO');
      s = { t: 'insert', table: name('a table name') };
      if (eat('(')) {
        s.cols = list(() => name('a column name'));
        need(')');
      }
      need('VALUES');
      s.rows = list(() => {
        const a = p;
        need('(');
        const v = list(expr);
        need(')');
        return { v, span: span(a) };
      });
    } else if (eat('UPDATE')) {
      s = { t: 'update', table: name('a table name') };
      const a = p;
      need('SET');
      s.set = list(() => {
        const c = name('a column name');
        need('=');
        return { c, e: expr() };
      });
      s.setSpan = span(a);
      const w = p;
      if (eat('WHERE')) {
        s.where = expr();
        s.whereSpan = span(w);
      }
    } else if (eat('DELETE')) {
      need('FROM');
      s = { t: 'delete', table: name('a table name') };
      const w = p;
      if (eat('WHERE')) {
        s.where = expr();
        s.whereSpan = span(w);
      }
    } else if (eat('BEGIN')) {
      eat('WORK');
      s = { t: 'begin' };
    } else if (eat('START')) {
      need('TRANSACTION');
      s = { t: 'begin' };
    } else if (eat('COMMIT')) {
      eat('WORK');
      s = { t: 'commit' };
    } else if (eat('ROLLBACK')) {
      eat('WORK');
      s = { t: 'rollback' };
      if (eat('TO')) {
        eat('SAVEPOINT');
        s.to = name('a savepoint name');
      }
    } else if (eat('SAVEPOINT')) s = { t: 'savepoint', name: name('a savepoint name') };
    else if (is('GRANT') || is('REVOKE')) {
      const grant = toks[p++].u === 'GRANT';
      const privs = list(() => {
        const x = (peek()?.u === 'SELECT' ? toks[p++].v : name('a privilege')).toUpperCase();
        if (x === 'ALL') {
          eat('PRIVILEGES');
          return 'ALL';
        }
        if (!['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(x))
          fail('SELECT, INSERT, UPDATE, DELETE or ALL');
        return x;
      });
      need('ON');
      eat('TABLE');
      const table = name('a table name');
      need(grant ? 'TO' : 'FROM');
      const u = peek();
      if (!u || (u.k !== 'id' && u.k !== 'str')) fail('a user name');
      p++;
      s = { t: 'grant', grant, privs, table, user: u.v };
    } else
      throw new SqlError(
        `QueryLens cannot visualize "${src.slice(t.s, t.e)}" yet.`,
        'Supported: SELECT, CREATE, ALTER, DROP, TRUNCATE, INSERT, UPDATE, DELETE, GRANT, REVOKE, BEGIN, SAVEPOINT, COMMIT, ROLLBACK.',
        t.s,
      );
    s.span = span(f);
    if (p < toks.length && !is(';')) fail('";" or the end of the statement');
    return s;
  }
  return {
    all() {
      const a = [];
      while (p < toks.length) {
        if (eat(';')) continue;
        a.push(statement());
      }
      return a;
    },
  };
}
