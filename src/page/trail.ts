// Runs in the user's own localhost tabs, after they agreed to it. It remembers the names of the buttons and links they
// clicked since the page loaded, in the memory of that page only, so that a board can open on the same section.
// It runs in the extension's own world: the page cannot see it, and nothing in the page changes.
import { Trail, type Where } from './steps.ts';
import { linesOf } from './watch.ts';

export interface Tab extends Where { lines: string[] }
const world = globalThis as { pagestatesTab?: () => Tab };
if (window === window.top && !world.pagestatesTab) {
  const trail = new Trail();
  // The board asks for this when it starts.
  world.pagestatesTab = () => ({ ...trail.where, lines: linesOf(document.body) });
}
