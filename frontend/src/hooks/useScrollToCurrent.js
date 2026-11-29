import { useEffect } from 'react';

/** Keeps the current step visible by scrolling its own panel, never the whole page. */
export function useScrollToCurrent(ref, at, steps) {
  useEffect(() => {
    const panel = ref.current;
    const current = panel?.querySelector('[aria-current="step"]');
    if (!current) return;
    const box = panel.getBoundingClientRect();
    const item = current.getBoundingClientRect();
	// A sticky button bar covers the top of some panels.
	const covered = panel.querySelector('.stepbar')?.offsetHeight || 0;
	if (item.top < box.top + covered || item.bottom > box.bottom) {
	  panel.scrollTop += item.top - box.top - covered - Math.max(8, (box.height - covered - item.height) / 2);
	}
    if (item.left < box.left || item.right > box.right) {
      panel.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
    }
  }, [ref, at, steps]);
}
