import VersionList from './VersionList.jsx';
import ExecutionTree from './ExecutionTree.jsx';
import FlowChart from './FlowChart.jsx';

const TABS = [
  { id: 'versions', label: 'All table versions', Panel: VersionList },
  { id: 'tree', label: 'Execution tree', Panel: ExecutionTree },
  { id: 'flow', label: 'Flow chart', Panel: FlowChart },
];

/** Three views of the same run. The dock is minimized, half height or full height. */
export default function Dock({ dock, setDock, player, afterClick }) {
  const { tab, size } = dock;
  const open = size !== 'min';
  const active = TABS.find((t) => t.id === tab) || TABS[0];
  const { steps, at, version } = player;

  const choose = (id, event) => {
    setDock({ tab: id, size: open ? size : 'half' });
    afterClick(event);
  };
  const onTabKey = (event) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const next = TABS[(TABS.indexOf(active) + move + TABS.length) % TABS.length];
    setDock({ tab: next.id, size: open ? size : 'half' });
    event.currentTarget.parentElement.querySelector(`#tab-${next.id}`).focus();
  };
  const select = (index, event) => {
    player.go(index);
    afterClick(event);
  };
  const resize = (next) => (event) => {
    setDock({ tab, size: next });
    afterClick(event);
  };

  return (
    <section id="dock" className={size} aria-label="More views">
      <div className="head">
        <div className="tabs" role="tablist" aria-label="Views of this run">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={open && t.id === active.id}
              aria-controls="dockpanel"
              tabIndex={t.id === active.id ? 0 : -1}
              onClick={(event) => choose(t.id, event)}
              onKeyDown={onTabKey}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sizes">
          {open && (
            <button type="button" onClick={resize(size === 'full' ? 'half' : 'full')}>
              {size === 'full' ? 'Half height' : 'Full height'}
            </button>
          )}
          <button type="button" aria-expanded={open} onClick={resize(open ? 'min' : 'half')}>
            {open ? 'Minimize' : 'Open'}
          </button>
        </div>
      </div>
      <div id="dockpanel" role="tabpanel" aria-labelledby={`tab-${active.id}`} hidden={!open}>
        {/* The key resets open cards and scroll position when a new script is run. */}
        {open && <active.Panel key={version} steps={steps} at={at} onSelect={select} />}
      </div>
    </section>
  );
}
