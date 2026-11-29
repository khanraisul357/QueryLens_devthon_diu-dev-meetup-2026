/** The part of the SQL text to mark for a step: its clause, or the word where an error occurred. */
export function highlightSpan(sql, step) {
  if (!step.error) return step.span || null;
  const pos = step.error.pos ?? -1;
  if (pos < 0 || pos >= sql.length) return null;
  const word = /^(\w+|\S)/.exec(sql.slice(pos));
  return [pos, pos + (word ? word[0].length : 1)];
}
