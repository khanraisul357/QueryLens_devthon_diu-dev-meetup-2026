import { useLayoutEffect, useRef } from 'react';

/** Slides rows from their old position to the new one, so sorting and filtering can be followed. */
export function useRowAnimation(containerRef, step, at) {
  const previous = useRef({ tops: new Map(), step: null });

  useLayoutEffect(() => {
    const container = containerRef.current;
    const last = previous.current;
    if (last.step && last.step.stmtNo !== step.stmtNo) container.scrollTop = 0;

    const origin = container.getBoundingClientRect().top - container.scrollTop;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tops = new Map();
    for (const row of container.querySelectorAll('tr[data-id]')) {
      const top = row.getBoundingClientRect().top - origin;
      tops.set(row.dataset.id, top);
      if (still || !last.step || last.step === step) continue;
      const before = last.tops.get(row.dataset.id);
      if (before === undefined) {
        row.animate(
          [
            { opacity: 0, transform: 'translateX(-14px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, easing: 'ease-out' },
        );
      } else if (before !== top) {
        row.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], {
          duration: 420,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
      }
    }
    previous.current = { tops, step };
  }, [containerRef, step, at]);
}
