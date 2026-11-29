export default function Transport({ player, step, afterClick }) {
  const { at, steps, editing, go, forward } = player;
  const atEnd = at === steps.length - 1;
  const atStart = editing || at === 0;
  const press = (action) => (event) => {
    action();
    // Choosing "Fix the SQL" must leave focus in the editor.
    if (!(atEnd && step.error && action === forward)) afterClick(event);
  };

  return (
    <footer>
      <button type="button" disabled={atStart} onClick={press(() => go(0))}>
        Restart<kbd>Home</kbd>
      </button>
      <button type="button" disabled={atStart} onClick={press(() => go(at - 1))}>
        Back<kbd>←</kbd>
      </button>
      <button type="button" id="next" className="primary" disabled={editing} onClick={press(forward)}>
        {atEnd ? (step.error ? 'Fix the SQL' : 'Replay') : 'Next step'}
        <kbd>Space</kbd>
      </button>
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
      </div>
      <span id="count">
        Step {at + 1} of {steps.length}
      </span>
    </footer>
  );
}
