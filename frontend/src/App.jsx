import { useRef, useState } from 'react';
import Header from './components/Header.jsx';
import SqlPanel from './components/SqlPanel.jsx';
import StepList from './components/StepList.jsx';
import Stage from './components/Stage.jsx';
import Transport from './components/Transport.jsx';
import Dock from './components/Dock.jsx';
import { usePlayer } from './hooks/usePlayer.js';
import { useKeyboard } from './hooks/useKeyboard.js';
import { useMysqlCheck } from './hooks/useMysqlCheck.js';

/** The one screen: write SQL, then step through how it runs. */
export default function App() {
  const player = usePlayer();
  const check = useMysqlCheck(player.verifiable);
  const [dock, setDock] = useState({ tab: 'versions', size: 'min' });
  const stageRef = useRef(null);
  // In full-height mode the output is hidden, so focus rests on the page and Space still steps.
  const focusStage = () => {
    document.activeElement?.blur();
    stageRef.current?.focus({ preventScroll: true });
  };

  const runAndFocus = (sql) => {
    player.run(sql);
    focusStage();
  };
  // After a mouse or touch click, hand Space back to "next step".
  const afterClick = (event) => event.detail > 0 && focusStage();

  useKeyboard(player, runAndFocus);

  const step = player.steps[player.at];

  return (
    <div className="app">
      <Header
        dialect={player.dialect}
        modes={player.modes}
        modeId={player.modeId}
        onDialect={(id) => {
          player.setDialect(id);
          focusStage();
        }}
        onMode={runAndFocus}
      />
      <main>
        <div className="left">
          <SqlPanel player={player} step={step} onRun={runAndFocus} />
          <StepList
            steps={player.steps}
            at={player.at}
            onSelect={(i, event) => {
              player.go(i);
              afterClick(event);
            }}
          />
        </div>
        <div className="right">
          <Stage ref={stageRef} player={player} step={step} check={check} hidden={dock.size === 'full'} />
          <Dock dock={dock} setDock={setDock} player={player} afterClick={afterClick} />
        </div>
      </main>
      <Transport player={player} step={step} afterClick={afterClick} />
      <div className="sr" aria-live="polite">
        {!player.editing &&
          `Step ${player.at + 1} of ${player.steps.length}. ${step.clause}. ${step.title}. ${step.detail}`}
      </div>
    </div>
  );
}
