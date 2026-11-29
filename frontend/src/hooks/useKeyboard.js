import { useEffect, useRef } from 'react';

/**
 * Space and arrows drive playback only outside the editor,
 * so typing a space in SQL never advances a step.
 */
export function useKeyboard(player, run) {
  const latest = useRef({ player, run });
  latest.current = { player, run };

  useEffect(() => {
    const onKey = (event) => {
      const { player: p, run: runSql } = latest.current;
      const { key, target } = event;
      if (p.editing) {
        const submit = key === 'Enter' && (event.ctrlKey || event.metaKey);
        if (submit || key === 'Escape') {
          event.preventDefault();
          runSql(p.draft);
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (key === 'Escape') {
        event.preventDefault();
        p.edit();
        return;
      }
      if (target.matches('select, input, textarea')) return;

      // Tabs and scrollable panels use the arrow keys themselves.
      const ownsArrows = target.closest('[role="tab"], [data-arrows], #out, pre');
      if (key === ' ') {
        // A focused button keeps its own Space action, except in the step list.
        if (target.matches('button') && !target.closest('#steps')) return;
        event.preventDefault();
        if (!event.repeat) p.forward();
      } else if ((key === 'ArrowRight' || key === 'ArrowLeft') && !ownsArrows) {
        event.preventDefault();
        p.go(p.at + (key === 'ArrowRight' ? 1 : -1));
      } else if ((key === 'Home' || key === 'End') && !target.closest('[data-arrows]')) {
        event.preventDefault();
        p.go(key === 'Home' ? 0 : p.steps.length - 1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
