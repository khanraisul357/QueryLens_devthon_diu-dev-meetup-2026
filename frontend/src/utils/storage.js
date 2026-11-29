const KEY = 'querylens.session';

// Storage can be blocked (private windows, strict settings), so every access is guarded.
export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function saveSession(sql, dialect) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sql, dialect }));
  } catch {
    /* The draft is a convenience only. */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* Nothing to clear. */
  }
}
