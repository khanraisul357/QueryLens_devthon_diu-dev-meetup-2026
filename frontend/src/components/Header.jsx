import { DIALECTS } from '../engine/dialects.js';

export default function Header({ dialect, modes, modeId, onDialect, onMode }) {
  return (
    <header>
      <h1>
        <span className="logo" aria-hidden="true" />
        QueryLens <span className="tag">Watch your SQL run, one step at a time</span>
      </h1>
      <div className="menus">
        <label>
          Database
          <select id="database" value={dialect.id} onChange={(e) => onDialect(e.target.value)}>
            {DIALECTS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mode
          <select
            id="mode"
            value={modeId || 'own'}
            onChange={(e) => {
              const mode = modes.find((m) => m.id === e.target.value);
              if (mode) onMode(mode.sql);
            }}
          >
            {modes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            <option value="own" hidden>
              Your own SQL
            </option>
          </select>
        </label>
      </div>
    </header>
  );
}
