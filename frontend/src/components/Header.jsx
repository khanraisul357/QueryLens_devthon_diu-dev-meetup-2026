import { EXAMPLES } from '../data/examples.js';

export default function Header({ exampleIndex, onPick }) {
  return (
    <header>
      <h1>
        <span className="logo" aria-hidden="true" />
        QueryLens <span className="tag">Watch your SQL run, one step at a time</span>
      </h1>
      <label>
        Example
        <select
          value={exampleIndex < 0 ? 'own' : exampleIndex}
          onChange={(e) => EXAMPLES[e.target.value] && onPick(EXAMPLES[e.target.value][1])}
        >
          {EXAMPLES.map(([name], i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
          <option value="own" hidden>
            Your own SQL
          </option>
        </select>
      </label>
    </header>
  );
}
