/** Public entry point of the engine: SQL text in, a list of visual steps out. No DOM access. */
import { SqlError } from './errors.js';
import { lex } from './lexer.js';
import { createParser } from './parser.js';
import { seed } from './seed.js';
import { handlers } from './statements.js';
import { lc } from './expression.js';

export const MAX_SQL_LENGTH = 5000;
const MAX_STEPS = 250;

function createSession(src) {
  let rowNumber = 1000;
  const session = {
    src,
    db: seed(),
    tx: null,
    grants: [],
    steps: [],
    result: null,
    statementNumber: 0,
    statementCount: 0,
    newRowId: () => `n${++rowNumber}`,
    table(name, pos) {
      const table = session.db.get(lc(name));
      if (!table) {
        const known = [...session.db.values()].map((t) => t.name).join(', ') || 'none';
        throw new SqlError(`Table "${name}" does not exist.`, `Tables right now: ${known}.`, pos);
      }
      return table;
    },
    push(step) {
      if (session.steps.length >= MAX_STEPS) {
        throw new SqlError(
          'This script has too many steps to visualize.',
          `The limit is ${MAX_STEPS}. Run fewer statements.`,
        );
      }
      session.steps.push({
        stmtNo: session.statementNumber,
        total: session.statementCount,
        db: [...session.db.values()].map((t) => ({ name: t.name, n: t.rows.length })),
        tx: session.tx ? { points: session.tx.points.map((p) => p.name) } : null,
        ...step,
      });
    },
  };
  return session;
}

/**
 * @returns {{steps: object[], error: object|null, verifiable: object|null}}
 * `verifiable` is set for a single successful MySQL-style SELECT that a real server can re-run.
 */
export function run(src) {
  const session = createSession(src);
  let error = null;
  let statements = [];
  try {
    if (src.length > MAX_SQL_LENGTH)
      throw new SqlError('This script is longer than 5,000 characters.', 'Visualize a smaller part.');
    statements = createParser(lex(src), src).all();
    if (!statements.length)
      throw new SqlError('There is no SQL to run.', 'Type a statement or choose an example.');
    session.statementCount = statements.length;
    for (const statement of statements) {
      session.statementNumber += 1;
      handlers[statement.t](session, statement);
    }
  } catch (caught) {
    let known = caught;
    if (caught instanceof RangeError)
      known = new SqlError('This statement is too complex to visualize.', 'Simplify it.');
    if (!(known instanceof SqlError)) throw caught;
    error = { message: known.message, hint: known.hint, pos: known.pos };
  }
  const [first] = statements;
  const canVerify = !error && statements.length === 1 && first.t === 'select' && !first.top;
  const verifiable = canVerify ? { sql: src, ordered: !!first.order, ...session.result } : null;
  return { steps: session.steps, error, verifiable };
}
