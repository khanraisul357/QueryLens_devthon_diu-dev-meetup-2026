const KEY = 'querylens.sql';

// Storage can be blocked (private windows, strict settings), so every access is guarded.
export function loadSql() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveSql(sql) {
  try {
    localStorage.setItem(KEY, sql);
  } catch {
    /* The draft is a convenience only. */
  }
}

export function clearSavedSql() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* Nothing to clear. */
  }
}
