import { SqlError } from './errors.js';

const PATTERNS = {
  space: /\s+/y,
  blockComment: /\/\*[\s\S]*?\*\//y,
  text: /'(?:[^']|'')*'/y,
  doubleQuoted: /"(?:[^"]|"")*"/y,
  backtick: /`[^`]*`/y,
  bracket: /\[[^\]]*\]/y,
  number: /\d+(?:\.\d+)?/y,
  word: /[A-Za-z_$][\w$]*/y,
  operator: /\|\||<>|!=|<=|>=|[=<>+\-*/%(),.;]/y,
};

/** Splits SQL text into tokens that remember their position, for highlighting. */
export function lex(src, dialect) {
  const tokens = [];
  let i = 0;
  const match = (name) => {
    const pattern = PATTERNS[name];
    pattern.lastIndex = i;
    return pattern.exec(src)?.[0];
  };
  const add = (token, text) => {
    tokens.push({ ...token, s: i, e: i + text.length });
    i += text.length;
  };
  const unquote = (text, quote) =>
    text
      .slice(1, -1)
      .split(quote + quote)
      .join(quote);
  const wrongQuote = (what) => {
    throw new SqlError(
      `${what} are not valid in ${dialect.name}.`,
      'Write the name without them, or use "double quotes".',
      i,
    );
  };
  const startsLineComment = () => {
    if (src[i] === '#') return dialect.hashComment;
    return (
      src.startsWith('--', i) && (!dialect.dashNeedsSpace || i + 2 === src.length || /\s/.test(src[i + 2]))
    );
  };

  while (i < src.length) {
    let text;
    if (startsLineComment()) {
      const end = src.indexOf('\n', i);
      i = end < 0 ? src.length : end;
    } else if ((text = match('space') || match('blockComment'))) {
      i += text.length;
    } else if ((text = match('text'))) {
      add({ k: 'str', v: unquote(text, "'") }, text);
    } else if ((text = match('doubleQuoted'))) {
      const kind = dialect.doubleQuoteIsText ? { k: 'str' } : { k: 'id', q: true };
      add({ ...kind, v: unquote(text, '"') }, text);
    } else if ((text = match('backtick'))) {
      if (!dialect.backtick) wrongQuote('Backticks');
      add({ k: 'id', v: text.slice(1, -1), q: true }, text);
    } else if ((text = match('bracket'))) {
      if (!dialect.bracket) wrongQuote('Square brackets');
      add({ k: 'id', v: text.slice(1, -1), q: true }, text);
    } else if ((text = match('number'))) {
      add({ k: 'num', v: Number(text), decimal: text.includes('.') }, text);
    } else if ((text = match('word'))) {
      add({ k: 'id', v: text, u: text.toUpperCase() }, text);
    } else if ((text = match('operator'))) {
      if (text === '||' && !dialect.concatPipes) {
        if (dialect.concatPlus)
          throw new SqlError(`${dialect.name} does not join text with ||.`, 'Use + instead.', i);
        add({ k: 'id', v: 'OR', u: 'OR' }, text); // MySQL reads || as OR
      } else add({ k: 'op', v: text }, text);
    } else {
      const unclosed = src[i] === "'" || src[i] === '"';
      throw new SqlError(
        unclosed ? 'This text value is missing its closing quote.' : `Unexpected character "${src[i]}".`,
        'Check the highlighted line.',
        i,
      );
    }
  }
  return tokens;
}
