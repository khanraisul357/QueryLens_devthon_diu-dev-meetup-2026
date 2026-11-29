import { useState } from 'react';
import { run as runEngine } from '../engine/index.js';
import { EXAMPLES } from '../data/examples.js';
import { loadSql, saveSql } from '../utils/storage.js';
import { buildScript } from '../utils/script.js';

/** Holds the current script, its steps and the playback position. */
export function usePlayer() {
  const [script, setScript] = useState(() => buildScript(loadSql() || EXAMPLES[0][1], runEngine));
  const [at, setAt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraftState] = useState(script.sql);
  const { sql, steps, verifiable } = script;

  const run = (next) => {
    setScript(buildScript(next, runEngine));
    setDraftState(next);
    setAt(0);
    setEditing(false);
    saveSql(next);
  };
  const setDraft = (next) => {
    setDraftState(next);
    saveSql(next);
  };
  const edit = () => {
    setDraftState(sql);
    setEditing(true);
  };
  const go = (index) => {
    if (!editing) setAt(Math.max(0, Math.min(steps.length - 1, index)));
  };
  const forward = () => {
    if (editing) return;
    if (at < steps.length - 1) setAt(at + 1);
    else if (steps[at].error) edit();
    else setAt(0);
  };

  return { sql, steps, verifiable, at, editing, draft, run, setDraft, edit, go, forward };
}
