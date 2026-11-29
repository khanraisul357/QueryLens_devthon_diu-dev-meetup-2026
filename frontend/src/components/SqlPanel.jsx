import { useEffect, useRef } from 'react';
import { MAX_SQL_LENGTH } from '../engine/index.js';
import { highlightSpan } from '../utils/highlight.js';

/** The editor. While stepping it turns into a read-only view with the running part marked. */
export default function SqlPanel({ player, step, onRun }) {
  const { editing, draft, sql, setDraft, edit } = player;
  const inputRef = useRef(null);
  const viewRef = useRef(null);
  const markRef = useRef(null);
  const span = highlightSpan(sql, step);

  useEffect(() => {
    if (editing) inputRef.current.focus();
  }, [editing]);

  useEffect(() => {
    const mark = markRef.current;
    if (mark) viewRef.current.scrollTop = Math.max(0, mark.offsetTop - viewRef.current.offsetTop - 40);
  }, [step, editing]);

  return (
    <section id="editor" aria-label="SQL editor">
      <div className="head">
        <h2>
          <label htmlFor="sql">Your SQL</label>
        </h2>
        <button
          type="button"
          className={editing ? 'primary' : ''}
          onClick={() => (editing ? onRun(draft) : edit())}
        >
          {editing ? 'Visualize' : 'Edit SQL'}
          <kbd>{editing ? 'Ctrl ↵' : 'Esc'}</kbd>
        </button>
      </div>
      {editing ? (
        <textarea
          id="sql"
          ref={inputRef}
          className="code"
          spellCheck="false"
          autoCapitalize="off"
          autoComplete="off"
          maxLength={MAX_SQL_LENGTH}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      ) : (
        <pre ref={viewRef} className="code" tabIndex={0} aria-label="SQL with the running part highlighted">
          {span ? (
            <>
              {sql.slice(0, span[0])}
              <mark ref={markRef} className={step.error ? 'err' : ''}>
                {sql.slice(...span)}
              </mark>
              {sql.slice(span[1])}
            </>
          ) : (
            sql
          )}
        </pre>
      )}
    </section>
  );
}
