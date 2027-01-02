// What stands out in a view, compared with Original and the other views. Only facts, never "this is wrong".
// Plain functions, no browser code.
import type { State } from './states.ts';

/** What a person can see in a view. */
export interface Seen {
  /** The visible text, line by line. */
  lines: string[];
  /** How many things are drawn besides text, such as pictures, boxes and spinners. */
  drawn: number;
  /** The names of animations that never end, such as a spinner, and of parts that say they are busy. */
  busy: string[];
  /** How many pixels the page is wider than the screen. */
  wider: number;
  path: string;
  /** The titles, and the names of the tabs and links that are marked as chosen. They tell where a person is. */
  titles: string[];
  chosen: string[];
}
/** `before`: it happened on the way to this section, so it says little about it. */
export interface PageError { how: 'uncaught' | 'rejected' | 'logged'; name: string; text: string; before?: boolean }
/** One view, once it is quiet. `changed` is false when PageStates had nothing to change in it. */
export interface Look { seen: Seen; errors: PageError[]; changed: boolean }
export type Looks = Partial<Record<State, Look>>;

/** These come from a comparison with other views, so they only hold for the section that all of them show. */
export const COMPARED: readonly Kind[] = ['moved', 'same', 'waiting', 'says-empty', 'no-effect'];
export type Kind = 'crashed' | 'replaced' | 'blank' | 'moved' | 'same' | 'waiting' | 'says-empty' | 'code-word' | 'wide' | 'error' | 'no-effect';
/** `text` says what was seen, and `why` says why it matters. */
export interface Warning { kind: Kind; text: string; why: string }

const NAMES: Partial<Record<State, string>> = { slow: 'Slow', empty: 'Empty' };
const HALF = 0.5; // of the text that should have stayed
const SHARED = 0.6; // of the words that Original does not have
const EQUAL = 0.98; // of all words
const TOO_WIDE = 20; // pixels. A scrollbar alone takes about 15
const MISTAKES = /^(TypeError|ReferenceError|RangeError)$/; // mistakes in the code, not failed requests
const COUNTS = /\p{N}/u; // "Updated 3 seconds ago" is different in every view, whatever its state
const CODE_WORDS = /(?<![\p{L}\p{N}_])(null|undefined|NaN|Invalid Date|\[object Object\])(?![\p{L}\p{N}_])/u;
const NOTHING_HERE = 'People may think that there is nothing here, but the data failed to load.';
const GAVE_UP = /time(d|-)? ?out|abort|cancel/i; // the page stopped waiting for its data
const NOT_THE_PAGE = /failed to fetch|load failed|networkerror|hydrat/i; // failed requests, and timing in development

const words = (lines: readonly string[]) => lines.flatMap((l) => l.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
const without = (lines: readonly string[], other: readonly string[]) => { const known = new Set(other); return lines.filter((l) => !known.has(l)); };

/** How much of the words two texts share, from 0 to 1. A word that appears twice counts twice. */
export function shared(a: readonly string[], b: readonly string[]): number {
  const left = new Map<string, number>(), one = words(a), two = words(b);
  for (const w of one) left.set(w, (left.get(w) ?? 0) + 1);
  let both = 0;
  for (const w of two) { const n = left.get(w) ?? 0; if (n) { both++; left.set(w, n - 1); } }
  const most = Math.max(one.length, two.length);
  return most ? both / most : 1;
}

/** A clock or a counter is different in every copy. */
export const withoutNumbers = (lines: readonly string[]) => lines.map((l) => l.replace(/\p{N}+/gu, '').replace(/\s+/g, ' ').trim());
/** In a page with a lot of text, one sentence is less than 2% of it. So every word counts, but not the numbers. */
export const saysTheSame = (a: readonly string[], b: readonly string[]) => shared(a, b) >= EQUAL && shared(withoutNumbers(a), withoutNumbers(b)) === 1;

/** Lines of Original that should also be here, because this state leaves them alone. */
function shouldStay(state: State, looks: Looks, texts: readonly string[]): { all: string[]; fromData: string[] } {
  const original = looks.original!.seen.lines, slow = looks.slow?.seen.lines ?? [];
  const values = texts.map((t) => t.toLowerCase());
  const plain = [...new Set(original)].filter((l) => { const low = l.toLowerCase(); return !values.some((v) => low.includes(v)); });
  // Long text and Missing data keep every row, so the rest of each row should still be there.
  if (state === 'long' || state === 'missing') return { all: plain, fromData: without(plain, slow) };
  // In the other states the rows are gone, and with them the words that each row repeats. What stays is
  // what the page also shows without its data.
  const frame = state === 'slow' ? [] : plain.filter((l) => slow.includes(l));
  if (frame.length > 1) return { all: frame, fromData: [] };
  const times = new Map<string, number>();
  for (const l of original) times.set(l, (times.get(l) ?? 0) + 1);
  return { all: plain.filter((l) => times.get(l) === 1 && /\p{L}/u.test(l)), fromData: [] };
}

const lostHalf = (lines: string[], seen: Seen, least: number) => { const gone = without(lines, seen.lines).length; return gone >= least && gone / lines.length >= HALF; };

function errorsOf(state: State, looks: Looks): PageError[] {
  const normal = new Set(looks.original!.errors.map((e) => e.text));
  return looks[state]!.errors.filter((e) => !normal.has(e.text) && !NOT_THE_PAGE.test(e.text)
    // In Server error, a good page also logs or rejects a failed request, and in Slow one that took too long.
    // A mistake in the code is something else.
    && ((state !== 'error' && state !== 'slow') || MISTAKES.test(e.name) || (e.how === 'uncaught' && !(state === 'slow' && GAVE_UP.test(`${e.name} ${e.text}`)))));
}

function sameAs(view: Look, other: Look | undefined, original: Look): boolean {
  if (!other?.changed) return false;
  const here = without(view.seen.lines, original.seen.lines), there = without(other.seen.lines, original.seen.lines);
  const a = words(here).length, b = words(there).length;
  // No words of their own: a spinner must not be mistaken for an empty page.
  if (!a && !b) return Math.abs(view.seen.drawn - other.seen.drawn) <= Math.max(1, other.seen.drawn * 0.05);
  // A sentence that only this view shows is most likely its message, even between many zeros.
  if (without(here, there).some((l) => letters(l) > 1 && shared([l], there) < SHARED)) return false;
  return shared(here, there) >= SHARED;
}

const quote = (line: string) => `“${line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line}”`;
/** How many real words a line has. Some languages write a whole sentence without spaces. */
const letters = (line: string) => { const all = line.match(/[\p{L}\p{M}]{2,}/gu) ?? []; return all.length === 1 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]{4}/u.test(all[0]) ? 2 : all.length; };

/** A sign that this part of the page is still loading: a line or an animation that belongs to Slow. */
function stillWaiting(state: State, looks: Looks): string | null {
  const { slow, empty, original } = looks, seen = looks[state]!.seen;
  if (!slow?.changed) return null;
  const normal = original!.seen;
  const line = without(slow.seen.lines, normal.lines).find((l) => seen.lines.includes(l) && letters(l) > 0
    // Slow and Empty may share a normal sentence, such as "Select a chat". Three dots mean waiting in any language.
    && (/(…|\.\.\.)$/.test(l) || (state === 'error' && !COUNTS.test(l) && !!empty && !empty.seen.lines.includes(l))));
  if (line) return `Still says ${quote(line)}, like Slow`;
  const count = (names: string[], name: string) => names.filter((n) => n === name).length;
  const isBusy = slow.seen.busy.some((n) => count(slow.seen.busy, n) > count(normal.busy, n) && count(seen.busy, n) > count(normal.busy, n));
  return isBusy ? 'Still shows a loading animation, like Slow' : null;
}
/** A sentence that only Empty and this view show, such as "No orders yet". */
function saysEmpty(looks: Looks): string | null {
  const { empty, slow, original, error } = looks;
  if (!empty?.changed) return null;
  const line = without(empty.seen.lines, [...original!.seen.lines, ...(slow?.seen.lines ?? [])]).find((l) => error!.seen.lines.includes(l) && letters(l) > 1 && !COUNTS.test(l));
  return line ? `Says ${quote(line)}, like Empty` : null;
}

/**
 * Everything that stands out in one view, the most important first.
 * `texts` gives the values from the data that this state changed, or could have changed.
 * `isAlone`: this view shows another section than Original. Then only what is wrong in itself counts.
 */
export function findWarnings(state: State, looks: Looks, texts: () => readonly string[], isAlone = false): Warning[] {
  const view = looks[state], original = looks.original;
  if (state === 'original' || !view?.changed || !original) return [];
  const { seen } = view, normal = original.seen, found: Warning[] = [];
  const add = (kind: Kind, text: string, why: string) => found.push({ kind, text, why });
  const errors = errorsOf(state, looks);

  if (seen.path !== normal.path) add('moved', `Sent to another page: ${seen.path}`, `Original stays on ${normal.path}.`);
  else {
    const own = without(seen.lines, [...normal.lines, ...(looks.slow?.seen.lines ?? [])]);
    const stay = errors.length ? shouldStay(state, looks, texts()) : null;
    const first = errors.find((e) => e.how !== 'logged') ?? errors[0];
    // Words that Original does not have, such as "Loading...", are a message and not a blank page.
    const left = words(seen.lines).length, isBlank = left <= 2 && !words(without(seen.lines, normal.lines)).length && seen.drawn === 0 && !seen.busy.length && words(normal.lines).length >= 5;
    const allLost = !!stay && (isAlone ? left <= 2 : lostHalf(stay.all, seen, 1)), partLost = !!stay && !isAlone && lostHalf(stay.fromData, seen, 2);
    if (allLost || partLost) {
      if (first.how === 'logged' && words(own).length > 1) add('replaced', `An error screen replaced ${allLost ? 'the page' : 'part of the page'}: ${first.text}`, 'Check that this is the screen you want people to see.');
      else add('crashed', `Crashed: ${first.text}`, allLost ? 'Most of the page is gone.' : 'Part of the page is gone.');
    } else if (isBlank) add('blank', left ? `Almost blank: only ${quote(seen.lines.join(' '))} is left` : 'Blank page', 'Original shows more here.');
    else if (isAlone) { /* nothing to compare with */ }
    else if (state === 'error' && saysTheSame(seen.lines, normal.lines)) add('no-effect', 'Looks the same as Original', 'These requests may not affect what this page shows.');
    else if (state === 'error') {
      const same = (['slow', 'empty'] as const).filter((s) => sameAs(view, looks[s], original));
      if (same.length) add('same', `Looks the same as ${same.map((s) => NAMES[s]).join(' and ')}`, same.length > 1 ? 'Nothing tells people that the page has failed.' : same[0] === 'slow' ? 'People may keep waiting for a page that has failed.' : NOTHING_HERE);
      else {
        const waiting = stillWaiting(state, looks), empty = saysEmpty(looks);
        if (waiting) add('waiting', waiting, 'People may keep waiting for something that has failed.');
        if (empty) add('says-empty', empty, NOTHING_HERE);
      }
    } else if (state !== 'slow') {
      const waiting = stillWaiting(state, looks);
      if (waiting) add('waiting', waiting, 'People may keep waiting, but the data is already here.');
    }
    const word = CODE_WORDS.exec(without(seen.lines, normal.lines).join('\n'))?.[0];
    if (word && !normal.lines.some((l) => l.includes(word))) add('code-word', `Shows the word “${word}”`, 'It comes from the code, and means nothing to people.');
    const mistake = errors.find((e) => MISTAKES.test(e.name) && !e.before);
    if (mistake && !allLost && !partLost) add('error', `An error happened: ${mistake.text}`, 'Most of the page is still there.');
  }
  if (seen.wider > TOO_WIDE && normal.wider <= TOO_WIDE) add('wide', `Wider than the screen by ${seen.wider} pixels`, 'People have to scroll sideways.');
  return found;
}

/** A failed request that is tried again and again, such as in React Query. The page has not given up yet. */
export function isStillTrying(tries: readonly number[], now: number): boolean {
  if (tries.length < 2) return false;
  const last = tries[tries.length - 1], gap = last - tries[tries.length - 2];
  // Libraries wait twice as long before each new try.
  return now - last < gap * 2.5 + 500;
}
