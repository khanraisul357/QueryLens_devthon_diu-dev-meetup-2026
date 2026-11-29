import { useState } from 'react';
import { run as runEngine } from '../engine/index.js';
import { getDialect } from '../engine/dialects.js';
import { getModes } from '../data/modes.js';
import { loadSession, saveSession } from '../utils/storage.js';
import { buildScript } from '../utils/script.js';

const DEFAULT_MODE = 'select';
const modeSql = (dialect, id) => {
  const modes = getModes(dialect);
  return (modes.find((m) => m.id === id) || modes.find((m) => m.id === DEFAULT_MODE)).sql;
};

function initialScript() {
  const saved = loadSession();
  const dialect = getDialect(saved.dialect);
  return buildScript(saved.sql || modeSql(dialect, DEFAULT_MODE), dialect.id, runEngine);
}

/** Holds the current database, script, its steps and the playback position. */
export function usePlayer() {
  const [script, setScript] = useState(() => ({ ...initialScript(), version: 0 }));
  const [at, setAt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraftState] = useState(script.sql);
  const { sql, steps, verifiable, version } = script;
  const dialect = getDialect(script.dialect);
  const modes = getModes(dialect);
  const modeId = modes.find((m) => m.sql === (editing ? draft : sql))?.id;

  const run = (next, dialectId = dialect.id) => {
    setScript((before) => ({ ...buildScript(next, dialectId, runEngine), version: before.version + 1 }));
    setDraftState(next);
    setAt(0);
    setEditing(false);
    saveSession(next, dialectId);
  };
  /** A mode is rewritten for the new database; your own SQL is kept and run under its rules. */
  const setDialect = (id) => {
    const text = editing ? draft : sql;
    run(modeId ? modeSql(getDialect(id), modeId) : text, id);
  };
  const setDraft = (next) => {
    setDraftState(next);
    saveSession(next, dialect.id);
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

  return {
    sql,
    steps,
    verifiable,
    version,
    dialect,
    modes,
    modeId,
    at,
    editing,
    draft,
    run,
    setDialect,
    setDraft,
    edit,
    go,
    forward,
  };
}
