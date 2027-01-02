// Tells if two copies of a page show the same section. Plain functions, no browser code.
import { saysTheSame, shared, withoutNumbers } from './warnings.ts';

/** What tells a person where they are: the text, the titles, and the tabs and links that are marked as chosen. */
export interface Sight { lines: string[]; titles: string[]; chosen: string[] }

// How much two copies share: surely the same section, and probably another one.
const CLOSE = 0.9, FAR = 0.8;
const MOST = 0.8; // of the difference
const BETTER = 0.02;

const all = (s: Sight) => [...s.lines, ...s.titles, ...s.chosen];

export const likeness = (a: Sight, b: Sight) => shared(all(a), all(b));
export const isSame = (a: Sight, b: Sight) => saysTheSame(all(a), all(b));
/** A click brought the page closer, also when there was not much left to win. */
export const isCloser = (now: number, before: number) => now - before > Math.min(BETTER, (1 - before) / 4);
/** So much closer that no other click can be missing. */
export const isThere = (now: number, before: number) => now >= CLOSE && now - before >= (1 - before) * MOST;

/** The user's tab shows another section than the board. Live content alone is no reason to say so, but another title is. */
export function isElsewhere(tab: Sight, seen: Sight): boolean {
  if (!tab.lines.length || isSame(tab, seen)) return false;
  const lacks = (wanted: string[], there: string[]) => { const known = new Set(withoutNumbers(there)); return withoutNumbers(wanted).some((w) => w && !known.has(w)); };
  return likeness(tab, seen) < FAR || lacks(tab.titles, seen.titles) || lacks(tab.chosen, seen.chosen);
}
