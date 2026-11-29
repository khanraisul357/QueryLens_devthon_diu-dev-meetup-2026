import { SqlError } from './errors.js';

/** Splits SQL text into tokens that remember their position, for highlighting. */
export function lex(src) {
  const re =
    /(\s+|--[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*'|"(?:[^"]|"")*")|(\d+(?:\.\d+)?)|(`[^`]*`)|([A-Za-z_]\w*)|(<>|!=|<=|>=|[=<>+\-*\/%(),.;])/y;
  const out = [];
  let i = 0;
  while (i < src.length) {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m)
      throw new SqlError(
        src[i] === "'" || src[i] === '"'
          ? 'This text value is missing its closing quote.'
          : `Unexpected character "${src[i]}".`,
        'Check the highlighted line.',
        i,
      );
    const s = i,
      e = re.lastIndex;
    i = e;
    if (m[1]) continue;
    if (m[2])
      out.push({
        k: 'str',
        v: m[2]
          .slice(1, -1)
          .split(m[2][0] + m[2][0])
          .join(m[2][0]),
        s,
        e,
      });
    else if (m[3]) out.push({ k: 'num', v: Number(m[3]), s, e });
    else if (m[4]) out.push({ k: 'id', v: m[4].slice(1, -1), s, e, q: true });
    else if (m[5]) out.push({ k: 'id', v: m[5], u: m[5].toUpperCase(), s, e });
    else out.push({ k: 'op', v: m[6], s, e });
  }
  return out;
}
