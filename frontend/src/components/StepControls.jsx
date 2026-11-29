/** Back and Next step buttons that stay at the top of a tab while it scrolls. */
export default function StepControls({ steps, at, onSelect }) {
  const atEnd = at === steps.length - 1;
  const target = atEnd ? 0 : at + 1;

  return (
    <div className="stepbar">
      <button type="button" disabled={at === 0} onClick={(event) => onSelect(at - 1, event)}>
        Back
      </button>
      <button type="button" className="primary" onClick={(event) => onSelect(target, event)}>
        {atEnd ? 'Replay' : 'Next step'}
      </button>
      <span>
        Step {at + 1} of {steps.length}: <b>{steps[at].clause}</b>
      </span>
    </div>
  );
}