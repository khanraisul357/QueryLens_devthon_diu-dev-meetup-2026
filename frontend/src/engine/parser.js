import { SqlError } from './errors.js';

export const AGGREGATES = ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'];
const RESERVED = new Set(
  (
    'SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT OFFSET FETCH JOIN INNER LEFT RIGHT FULL CROSS OUTER ON AS AND OR ' +
    'NOT IN IS NULL LIKE BETWEEN EXISTS DISTINCT TOP ASC DESC SET VALUES UNION INTO TO'
  ).split(' '),
);
const COMPARISONS = ['=', '<>', '!=', '<=', '>=', '<', '>'];
const PRIVILEGES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

/** How this database spells "first n rows", used in hints. */
export const rowLimitHint = (dialect, n = 5) => {
  if (dialect.top) return `SELECT TOP ${n} ...`;
  return dialect.limit ? `LIMIT ${n}` : `FETCH FIRST ${n} ROWS ONLY`;
};

/** Recursive-descent parser: tokens in, a list of statement trees out. */
export function createParser(tokens, src, dialect) {
  let p = 0;
  let depth = 0;
  const peek = (offset = 0) => tokens[p + offset];
  const is = (word, offset = 0) => {
    const t = peek(offset);
    return !!t && (t.u === word || (t.k === 'op' && t.v === word));
  };
  const eat = (word) => (is(word) ? tokens[p++] : null);
  const eatAny = (...words) => words.some((w) => eat(w));
  const stop = (message, hint, token = peek()) => {
    throw new SqlError(message, hint, token ? token.s : src.length);
  };
  const fail = (what) => {
    const t = peek();
    stop(
      t
        ? `Expected ${what}, but found "${src.slice(t.s, t.e)}".`
        : `Expected ${what}, but the statement ended.`,
      'Compare your statement with one of the modes.',
    );
  };
  const need = (word) => eat(word) || fail(`"${word}"`);
  const name = (what = 'a name') => {
    const t = peek();
    if (!t || t.k !== 'id' || (!t.q && RESERVED.has(t.u))) fail(what);
    p++;
    return t.v;
  };
  const wholeNumber = () => {
    const t = peek();
    if (!t || t.k !== 'num' || !Number.isInteger(t.v)) fail('a whole number');
    p++;
    return t.v;
  };
  const span = (from) => [tokens[from].s, tokens[p - 1].e];
  const list = (read) => {
    const items = [read()];
    while (eat(',')) items.push(read());
    return items;
  };
  const node = (from, fields) => Object.assign(fields, { span: span(from) });

  /* ---------- expressions ---------- */
  function expression() {
    if (++depth > 60) stop('This expression is nested too deeply to visualize.', 'Simplify the brackets.');
    const result = or();
    depth--;
    return result;
  }
  function chain(operators, next) {
    const from = p;
    let left = next();
    while (operators.some((op) => is(op))) {
      const token = tokens[p++];
      left = node(from, { t: 'bin', op: token.u || token.v, l: left, r: next() });
    }
    return left;
  }
  const or = () => chain(['OR'], and);
  const and = () => chain(['AND'], not);
  const sum = () => chain(['+', '-', '||'], product);
  const product = () => chain(['*', '/', '%'], primary);

  function not() {
    const from = p;
    if (eat('NOT')) return node(from, { t: 'not', a: not() });
    return predicate();
  }
  function predicate() {
    const from = p;
    const left = sum();
    for (const op of COMPARISONS) if (eat(op)) return node(from, { t: 'bin', op, l: left, r: sum() });
    if (eat('IS')) {
      const neg = !!eat('NOT');
      need('NULL');
      return node(from, { t: 'isnull', a: left, neg });
    }
    const neg = !!eat('NOT');
    if (eat('LIKE')) return node(from, { t: 'like', a: left, b: sum(), neg });
    if (eat('BETWEEN')) {
      const lo = sum();
      need('AND');
      return node(from, { t: 'between', a: left, lo, hi: sum(), neg });
    }
    if (eat('IN')) {
      need('(');
      const body = is('SELECT') ? { q: select() } : { items: list(expression) };
      need(')');
      return node(from, { t: 'in', a: left, neg, ...body });
    }
    if (neg) fail('LIKE, BETWEEN or IN after NOT');
    return left;
  }
  function subquery() {
    need('(');
    const q = select();
    need(')');
    return q;
  }
  function primary() {
    const from = p;
    const t = peek();
    if (!t) fail('a value');
    if (t.k === 'num' || t.k === 'str') {
      p++;
      return node(from, { t: 'lit', v: t.v, decimal: t.decimal });
    }
    if (eat('NULL')) return node(from, { t: 'lit', v: null });
    if (eat('-'))
      return node(from, { t: 'bin', op: '-', l: { t: 'lit', v: 0, span: [t.s, t.s] }, r: primary() });
    if (eat('EXISTS')) return node(from, { t: 'exists', q: subquery() });
    if (is('(')) {
      if (is('SELECT', 1)) {
        const q = subquery();
        return node(from, { t: 'sub', q });
      }
      p++;
      const inner = expression();
      need(')');
      return inner;
    }
    if (t.k === 'id' && is('(', 1)) {
      if (!AGGREGATES.includes(t.u)) {
        stop(`The function ${t.v}() is not supported yet.`, `Supported functions: ${AGGREGATES.join(', ')}.`);
      }
      p += 2;
      let arg = null;
      let distinct = false;
      if (!(t.u === 'COUNT' && eat('*'))) {
        distinct = !!eat('DISTINCT');
        arg = expression();
      }
      need(')');
      return node(from, { t: 'agg', fn: t.u, arg, distinct });
    }
    let n = name('a column or value');
    let tb = null;
    if (eat('.')) {
      tb = n;
      n = name('a column name');
    }
    return node(from, { t: 'col', tb, n });
  }

  /* ---------- SELECT ---------- */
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
    const from = p;
    const table = name('a table name');
    return node(from, { name: table, alias: alias() || table });
  }
  function selectItem() {
    const from = p;
    if (eat('*')) return node(from, { star: true });
    if (peek()?.k === 'id' && is('.', 1) && is('*', 2)) {
      const tb = peek().v;
      p += 3;
      return node(from, { star: true, tb });
    }
    const e = expression();
    const as = alias();
    return node(from, { e, alias: as, label: as || (e.t === 'col' ? e.n : src.slice(...e.span)) });
  }
  function joinType() {
    if (eat(',')) return 'CROSS';
    if (eat('JOIN')) return 'INNER';
    if (is('NATURAL')) stop('NATURAL JOIN is not supported yet.', 'Write the condition with JOIN ... ON.');
    if (!['INNER', 'LEFT', 'RIGHT', 'CROSS', 'FULL'].some((w) => is(w))) return null;
    if (is('FULL') && !dialect.fullJoin)
      stop(`${dialect.name} has no FULL OUTER JOIN.`, 'Use LEFT JOIN or RIGHT JOIN.');
    const type = tokens[p++].u;
    eat('OUTER');
    need('JOIN');
    return type;
  }
  function rowLimit(q) {
    const from = p;
    if (is('LIMIT')) {
      if (!dialect.limit) stop(`${dialect.name} does not support LIMIT.`, `Write: ${rowLimitHint(dialect)}`);
      p++;
      q.limit = wholeNumber();
      if (is(',')) {
        if (!dialect.limitComma)
          stop(`${dialect.name} does not support "LIMIT offset, count".`, 'Write: LIMIT count OFFSET offset');
        p++;
        q.offset = q.limit;
        q.limit = wholeNumber();
      } else if (eat('OFFSET')) q.offset = wholeNumber();
      q.limitName = 'LIMIT';
    } else if (is('OFFSET') || is('FETCH')) {
      if (!dialect.fetch && !(dialect.offsetOnly && is('OFFSET'))) {
        stop(`${dialect.name} does not support ${peek().u} here.`, `Write: ${rowLimitHint(dialect)}`);
      }
      if (dialect.top && !q.order)
        stop(`${dialect.name} needs ORDER BY before OFFSET and FETCH.`, 'Add ORDER BY, or use TOP.');
      if (dialect.top && q.limit !== undefined)
        stop('TOP cannot be combined with OFFSET.', 'Use one of them.');
      if (dialect.top && is('FETCH'))
        stop(`${dialect.name} needs OFFSET before FETCH.`, 'Write: OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY');
      if (eat('OFFSET')) {
        q.offset = wholeNumber();
        eatAny('ROWS', 'ROW');
        q.limitName = 'OFFSET';
      }
      if (eat('FETCH')) {
        if (!eatAny('FIRST', 'NEXT')) fail('FIRST or NEXT');
        q.limit = peek()?.k === 'num' ? wholeNumber() : 1;
        if (!eatAny('ROWS', 'ROW')) fail('ROWS');
        need('ONLY');
        q.limitName = 'FETCH';
      }
    } else return;
    q.clauses[q.limitName] = span(from);
  }
  function select() {
    const start = p;
    need('SELECT');
    const q = { t: 'select', joins: [], clauses: {} };
    /** Parses an optional clause and remembers where it is written, for highlighting. */
    const clause = (keyword, key, read) => {
      const from = p;
      if (!eat(keyword)) return;
      read();
      q.clauses[key] = span(from);
    };
    q.distinct = !!eat('DISTINCT');
    if (is('TOP')) {
      if (!dialect.top)
        stop(
          `TOP is SQL Server syntax. ${dialect.name} does not support it.`,
          `Write: ${rowLimitHint(dialect)}`,
        );
      p++;
      const bracketed = eat('(');
      q.limit = wholeNumber();
      if (bracketed) need(')');
      q.limitName = 'TOP';
    }
    q.items = list(selectItem);
    q.clauses.SELECT = span(start);
    if (q.limitName === 'TOP') q.clauses.TOP = q.clauses.SELECT;
    clause('FROM', 'FROM', () => {
      q.from = tableRef();
    });
    if (q.from) {
      for (;;) {
        const from = p;
        const type = joinType();
        if (!type) break;
        const ref = tableRef();
        let on = null;
        if (type !== 'CROSS') {
          need('ON');
          on = expression();
        }
        q.joins.push({ type, ref, on, span: span(from) });
      }
    }
    clause('WHERE', 'WHERE', () => {
      q.where = expression();
    });
    clause('GROUP', 'GROUP BY', () => {
      need('BY');
      q.group = list(expression);
    });
    clause('HAVING', 'HAVING', () => {
      q.having = expression();
    });
    clause('ORDER', 'ORDER BY', () => {
      need('BY');
      q.order = list(() => {
        const e = expression();
        const desc = !!eat('DESC');
        if (!desc) eat('ASC');
        return { e, desc };
      });
    });
    rowLimit(q);
    if (is('UNION')) stop('UNION is not supported yet.', 'Run each SELECT on its own.');
    return node(start, q);
  }

  /* ---------- table definitions ---------- */
  function columnDefinition() {
    const from = p;
    const column = { name: name('a column name') };
    const typeToken = peek();
    column.type = name('a data type').toUpperCase();
    if (!dialect.types.has(column.type)) {
      const examples = [...dialect.types].slice(0, 6).join(', ');
      stop(`${dialect.name} has no data type "${column.type}" here.`, `Try one of: ${examples}.`, typeToken);
    }
    column.size = null;
    if (eat('(')) {
      column.size = list(wholeNumber);
      need(')');
    }
    for (;;) {
      if (eat('PRIMARY')) {
        need('KEY');
        column.pk = column.nn = true;
      } else if (eat('NOT')) {
        need('NULL');
        column.nn = true;
      } else if (eat('UNIQUE')) column.uq = true;
      else if (eat('DEFAULT')) column.def = primary();
      else if (!eat('NULL')) break;
    }
    return node(from, column);
  }
  function createTable(first) {
    if (!eat('TABLE')) stop('Only CREATE TABLE is supported yet.', '', first);
    const s = { t: 'create', cols: [], pks: [] };
    if (eat('IF')) {
      need('NOT');
      need('EXISTS');
      s.ine = true;
    }
    s.table = name('a table name');
    need('(');
    list(() => {
      if (eat('PRIMARY')) {
        need('KEY');
        need('(');
        s.pks.push(...list(() => name()));
        need(')');
      } else if (is('FOREIGN') || is('CONSTRAINT') || is('CHECK')) {
        stop('Table constraints other than PRIMARY KEY are not supported yet.', '');
      } else s.cols.push(columnDefinition());
    });
    need(')');
    return s;
  }
  function alterTable() {
    need('TABLE');
    const s = { t: 'alter', table: name() };
    if (eat('ADD')) {
      if (is('COLUMN') && !dialect.addColumnKeyword)
        stop(`${dialect.name} uses ADD without the word COLUMN.`, 'Write: ALTER TABLE t ADD seats INT');
      eat('COLUMN');
      s.add = columnDefinition();
    } else if (eat('DROP')) {
      eat('COLUMN');
      s.drop = name('a column name');
    } else fail('ADD or DROP');
    return s;
  }

  /* ---------- data changes ---------- */
  function insert() {
    need('INTO');
    const s = { t: 'insert', table: name('a table name') };
    if (eat('(')) {
      s.cols = list(() => name('a column name'));
      need(')');
    }
    need('VALUES');
    s.rows = list(() => {
      const from = p;
      need('(');
      const v = list(expression);
      need(')');
      return { v, span: span(from) };
    });
    return s;
  }
  function optionalWhere(s) {
    const from = p;
    if (eat('WHERE')) {
      s.where = expression();
      s.whereSpan = span(from);
    }
    return s;
  }
  function update() {
    const s = { t: 'update', table: name('a table name') };
    const from = p;
    need('SET');
    s.set = list(() => {
      const c = name('a column name');
      need('=');
      return { c, e: expression() };
    });
    s.setSpan = span(from);
    return optionalWhere(s);
  }

  /* ---------- transactions and permissions ---------- */
  function transaction(first) {
    const mode = dialect.transactions;
    const tsql = mode === 'tsql';
    const word = first.u;
    if (word === 'BEGIN' || word === 'START') {
      if (word === 'START') {
        if (mode !== 'mysql' && dialect.id !== 'postgresql')
          stop(`${dialect.name} does not support START TRANSACTION.`, 'Write: BEGIN TRANSACTION', first);
        need('TRANSACTION');
      } else if (tsql) {
        if (!eatAny('TRANSACTION', 'TRAN'))
          stop(`In ${dialect.name}, BEGIN alone opens a code block.`, 'Write: BEGIN TRANSACTION', first);
      } else {
        if (mode === 'mysql' && is('TRANSACTION'))
          stop(`${dialect.name} does not support BEGIN TRANSACTION.`, 'Write: BEGIN or START TRANSACTION');
        eatAny('TRANSACTION', 'WORK');
      }
      return { t: 'begin' };
    }
    if (word === 'COMMIT') {
      eatAny('WORK', 'TRANSACTION', 'TRAN');
      return { t: 'commit' };
    }
    if (word === 'ROLLBACK') {
      const s = { t: 'rollback' };
      if (tsql) {
        if (eatAny('TRANSACTION', 'TRAN') && peek() && !is(';')) s.to = name('a savepoint name');
        else if (is('TO'))
          stop(`${dialect.name} does not use ROLLBACK TO.`, 'Write: ROLLBACK TRANSACTION name');
      } else {
        eatAny('WORK', 'TRANSACTION');
        if (eat('TO')) {
          eat('SAVEPOINT');
          s.to = name('a savepoint name');
        }
      }
      return s;
    }
    if (word === 'SAVE') {
      if (!tsql) stop(`SAVE TRANSACTION is SQL Server syntax.`, 'Write: SAVEPOINT name', first);
      if (!eatAny('TRANSACTION', 'TRAN')) fail('TRANSACTION');
      return { t: 'savepoint', name: name('a savepoint name') };
    }
    if (tsql) stop(`${dialect.name} does not support SAVEPOINT.`, 'Write: SAVE TRANSACTION name', first);
    return { t: 'savepoint', name: name('a savepoint name') };
  }
  function permission(first) {
    if (!dialect.grants)
      stop(
        `${dialect.name} has no users, so it has no GRANT or REVOKE.`,
        'Access is controlled by file permissions.',
        first,
      );
    const grant = first.u === 'GRANT';
    const privs = list(() => {
      const word = (is('SELECT') ? tokens[p++].v : name('a privilege')).toUpperCase();
      if (word === 'ALL') {
        eat('PRIVILEGES');
        return 'ALL';
      }
      if (!PRIVILEGES.includes(word)) fail('SELECT, INSERT, UPDATE, DELETE or ALL');
      return word;
    });
    need('ON');
    eat('TABLE');
    const table = name('a table name');
    need(grant ? 'TO' : 'FROM');
    const user = peek();
    if (!user || (user.k !== 'id' && user.k !== 'str')) fail('a user name');
    p++;
    return { t: 'grant', grant, privs, table, user: user.v };
  }

  function statement() {
    const from = p;
    const first = peek();
    if (is('SELECT')) return finish(select(), from);
    p++;
    switch (first.u) {
      case 'CREATE':
        return finish(createTable(first), from);
      case 'ALTER':
        return finish(alterTable(), from);
      case 'DROP': {
        need('TABLE');
        const s = { t: 'drop' };
        if (eat('IF')) {
          need('EXISTS');
          s.ie = true;
        }
        s.table = name('a table name');
        return finish(s, from);
      }
      case 'TRUNCATE': {
        if (!dialect.truncate) stop(`${dialect.name} has no TRUNCATE.`, 'Write: DELETE FROM table', first);
        eat('TABLE');
        return finish({ t: 'truncate', table: name('a table name') }, from);
      }
      case 'INSERT':
        return finish(insert(), from);
      case 'UPDATE':
        return finish(update(), from);
      case 'DELETE':
        need('FROM');
        return finish(optionalWhere({ t: 'delete', table: name('a table name') }), from);
      case 'BEGIN':
      case 'START':
      case 'COMMIT':
      case 'ROLLBACK':
      case 'SAVEPOINT':
      case 'SAVE':
        return finish(transaction(first), from);
      case 'GRANT':
      case 'REVOKE':
        return finish(permission(first), from);
      default:
        return stop(
          `QueryLens cannot visualize "${src.slice(first.s, first.e)}" yet.`,
          'Supported: SELECT, CREATE, ALTER, DROP, TRUNCATE, INSERT, UPDATE, DELETE, GRANT, REVOKE and transaction commands.',
          first,
        );
    }
  }
  function finish(s, from) {
    s.span = s.span || span(from);
    if (p < tokens.length && !is(';')) fail('";" or the end of the statement');
    return s;
  }

  return {
    all() {
      const statements = [];
      while (p < tokens.length) {
        if (eat(';')) continue;
        statements.push(statement());
      }
      return statements;
    },
  };
}
