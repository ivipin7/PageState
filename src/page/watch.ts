// Notices when the page is quiet: no data request is waiting, and its text has not changed for 2 seconds.
import type { Engine } from './engine.ts';

const STILL = 2000;

export function whenQuiet(engine: Engine): Promise<void> {
  return new Promise((ok) => {
    let last = performance.now();
    const observer = new MutationObserver(() => { last = performance.now(); });
    observer.observe(document, { subtree: true, childList: true, characterData: true });
    const timer = setInterval(() => {
      if (engine.pending) last = performance.now();
      if (document.readyState !== 'complete' || performance.now() - last < STILL) return;
      clearInterval(timer); observer.disconnect(); ok();
    }, 100);
  });
}
