import { useRef } from 'react';
import Header from './components/Header.jsx';
import SqlPanel from './components/SqlPanel.jsx';
import StepList from './components/StepList.jsx';
import Stage from './components/Stage.jsx';
import Transport from './components/Transport.jsx';
import { EXAMPLES } from './data/examples.js';
import { usePlayer } from './hooks/usePlayer.js';
import { useKeyboard } from './hooks/useKeyboard.js';
import { useMysqlCheck } from './hooks/useMysqlCheck.js';

/** The one screen: write SQL, then step through how it runs. */
export default function App() {
  const player = usePlayer();
  const check = useMysqlCheck(player.verifiable);
  const stageRef = useRef(null);
  const focusStage = () => stageRef.current?.focus({ preventScroll: true });

  const runAndFocus = (sql) => {
    player.run(sql);
    focusStage();
  };
  // After a mouse or touch click, hand Space back to "next step".
  const afterClick = (event) => event.detail > 0 && focusStage();

  useKeyboard(player, runAndFocus);

  const step = player.steps[player.at];
  const exampleIndex = EXAMPLES.findIndex(([, sql]) => sql === (player.editing ? player.draft : player.sql));

  return (
    <div className="app">
      <Header exampleIndex={exampleIndex} onPick={runAndFocus} />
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
        <Stage ref={stageRef} player={player} step={step} check={check} />
      </main>
      <Transport player={player} step={step} afterClick={afterClick} />
      <div className="sr" aria-live="polite">
        {!player.editing &&
          `Step ${player.at + 1} of ${player.steps.length}. ${step.clause}. ${step.title}. ${step.detail}`}
      </div>
    </div>
  );
}
