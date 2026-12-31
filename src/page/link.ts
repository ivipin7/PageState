// The messages between a view and the board, and how a view is named.
import type { Recorded } from '../core/match.ts';
import type { State } from '../core/states.ts';
import type { PageError, Seen } from '../core/warnings.ts';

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

export type FromView =
  | { type: 'ready'; state: State }
  | { type: 'recorded'; answer: Recorded }
  | { type: 'quiet' }
  | { type: 'seen'; seen: Seen } // what a person can see, just before `quiet` and after every change
  | { type: 'error'; error: PageError }
  | { type: 'touched' } // the user clicked or typed in this view
  | { type: 'alive' } // sent every second, so the board notices a freeze
  | { type: 'escape' } // Esc was pressed, and the page did not use it
  | { type: 'worker' } // the app uses a service worker or a shared worker
  | { type: 'held'; notCopied: string[] } // Original holds new writes and has private storage
  | { type: 'blocked'; what: string; why: string; missed?: boolean } // missed: the page got no real answer, so it may look wrong because of us
  | { type: 'changed'; request: string; fields: string[] };

export type FromBoard =
  | { type: 'recording'; answers: Recorded[]; choices: Record<string, boolean>; skip: string[] }
  | { type: 'more'; answer: Recorded }
  | { type: 'hold' }
  | { type: 'clickable' }
  | { type: 'release' };
