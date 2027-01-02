// The messages between a view and the board, and how a view is named.
import type { Recorded } from '../core/match.ts';
import type { State } from '../core/states.ts';
import type { PageError, Seen } from '../core/warnings.ts';
import type { Step, Where } from './steps.ts';

export const TAG = 'pagestates';
/** What a view reports when it stopped a worker, or did not start one. */
export const A_WORKER = 'Background worker';

/** A frame is named pagestates:<state>:<board code>, plus :private once Original no longer uses the real storage. */
export interface ViewName { state: State | 'prepare'; code: string; isPrivate: boolean }
export const writeName = (v: ViewName) => [TAG, v.state, v.code, ...(v.isPrivate ? ['private'] : [])].join(':');
export function readName(name: string): ViewName | null {
  const [tag, state, code, flag] = name.split(':');
  return tag === TAG && state && code ? { state: state as ViewName['state'], code, isPrivate: flag === 'private' } : null;
}

// Only prepare.ts can ask the browser for our extension's ID, so it checks the board and tells the page script.
// Both run before the page's own code, but either may be first: one tells at once, the other also asks.
const ASK = `${TAG}-ask`, OURS = `${TAG}-ours`;
/** For prepare.ts: this frame is on our own board. */
export function sayOurBoard() {
  const say = () => void window.dispatchEvent(new Event(OURS));
  window.addEventListener(ASK, say, { once: true });
  say();
}
/** For the page script: runs `then` before the page's own code, but only on our own board. */
export function onOurBoard(then: () => void) {
  window.addEventListener(OURS, then, { once: true });
  window.dispatchEvent(new Event(ASK));
}

export type FromView =
  | { type: 'ready'; state: State }
  | { type: 'recorded'; answer: Recorded }
  | { type: 'quiet' }
  | { type: 'seen'; seen: Seen } // what a person can see, just before `quiet` and after every change
  | { type: 'gave-up'; seen: Seen } // Slow: the page stopped waiting for data. This is what it showed until then
  | { type: 'error'; error: PageError }
  | { type: 'touched' } // the user clicked or typed in this view
  | { type: 'where'; where: Where } // where in the app this view is now, sent when that changes
  | { type: 'arrived'; missing: string | null; seen: Seen } // the clicks were repeated, or this button was not there
  | { type: 'alive' } // sent every second, so the board notices a freeze, and when the board asks
  | { type: 'escape' } // Esc was pressed, and the page did not use it
  | { type: 'worker' } // the app uses a service worker or a shared worker
  | { type: 'held'; notCopied: string[] } // Original holds new writes and has private storage
  | { type: 'blocked'; what: string; why: string; missed?: boolean } // missed: the page got no real answer, so it may look wrong because of us
  | { type: 'changed'; request: string; fields: string[] };

export type FromBoard =
  | { type: 'recording'; answers: Recorded[]; choices: Record<string, boolean>; skip: string[]; steps: Step[] }
  | { type: 'go'; steps: Step[]; patience: number } // repeat these clicks now
  | { type: 'here'; steps: Step[] } // the other views follow to where this view is
  | { type: 'more'; answer: Recorded }
  | { type: 'there' } // is a page of the app still in this view?
  | { type: 'hold' }
  | { type: 'clickable' }
  | { type: 'release' };
