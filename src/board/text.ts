// Every word the board says about a state, and what it can say about a view.
import type { State } from '../core/states.ts';
import type { Warning } from '../core/warnings.ts';
import { A_WORKER } from '../page/link.ts';
import { askedForMore } from './found.ts';
import type { Session, View } from './session.ts';

export const NAMES: Record<State, string> = { original: 'Original', empty: 'Empty', slow: 'Slow', error: 'Server error', long: 'Long text', missing: 'Missing data' };
export const MEANS: Record<State, string> = {
  original: 'Your page as it is now',
  empty: 'Every list is empty',
  slow: 'The data has not arrived',
  error: 'Every data request fails',
  long: 'Every text is much longer',
  missing: 'Every second row lost its text',
};
const NOTHING: Partial<Record<State, string>> = {
  empty: 'This page has no lists, so Empty changes nothing here.',
  long: 'This page has no text from requests, so Long text changes nothing here.',
  missing: 'This page has no text from requests, so Missing data changes nothing here.',
};

export const NO_REQUESTS = "This page got its data before it reached the browser, or it has none. PageStates can't change that data yet.";
export const ALL_OFF = 'Every request is switched off, so the other views change nothing.';
export const WORKER = 'This app uses a background worker. While this board is open, saving may also be blocked in your other localhost tabs that use one.';
export const INTRO = 'These are live copies of your page. Click one to use it.';
export const LOGIN_RAN_OUT = 'Your login ran out on this board. Your own tab is not affected.';
export const TAKES_LONG = 'Your app needs a while to answer. Still waiting…';
export const WORKER_STOPPED = 'This app uses a web worker, which is stopped here.';
export const RESTLESS = 'This view keeps loading, so it could not be checked.';
export const ELSEWHERE = 'Your tab shows another part of your app. Go there in one view, then press “Bring the other views here”.';
export const NOT_YET = 'One moment. Saving is not blocked yet.';

/** True when a view that should differ from Original had nothing to change. */
export function changedNothing(session: Session, view: View): boolean {
  return (view.quiet || session.isReloading(view)) && view.state in NOTHING && ![...session.facts.get(view.state)!.changed.values()].some((fields) => fields.length);
}

export type Fix = 'reload' | 'bring-back';
export interface Note { text: string; detail?: string; fix?: Fix }

/** What is worth saying about a view now, besides its warnings, or null. */
export function noteFor(session: Session, state: State): Note | null {
  const view = session.views.get(state);
  if (session.without.includes(state)) return { text: 'Left out, because it froze the board.', fix: 'bring-back' };
  if (!view) return null;
  if (view.gone) return { text: view.ready ? 'This view left your app.' : 'Could not simulate this state.', fix: 'reload' };
  if (state === 'original' && session.open === state && !session.isProtected) return { text: NOT_YET };
  if (state !== 'original' && session.isRestless(view)) return { text: RESTLESS, detail: 'The page loads itself again and again, or never finishes.' };
  if (view.lost !== null) return { text: view.lost ? `Could not get to the same place: “${view.lost}” was not there.` : 'Could not get to the same place: a button was not there.' };
  const last = view.blocked.at(-1);
  if (last?.what === 'New tab') return { text: 'Not opened. A new tab would be your real app.' };
  // Before "nothing to change": without an answer, nobody knows what the page has.
  const asked = askedForMore(session.facts, state);
  if (asked.length) return { text: 'This view asked for something new, so part of it may look wrong.', detail: list(asked) };
  if (changedNothing(session, view)) return { text: NOTHING[state]! };
  if (session.isTrying(state)) return { text: 'Still trying…', detail: 'The app asks again before it gives up.' };
  // Only what the user did. Many pages also send small reports by themselves.
  const saved = view.blocked.findLast((b) => b.byUser);
  if (saved) return { text: `Not sent: ${saved.what}`, detail: saved.why };
  if (state === 'original' && view.blocked.some((b) => b.what === A_WORKER)) return { text: WORKER_STOPPED, detail: 'Parts of the page that need it may not work on this board. Your own tab is not affected.' };
  return null;
}
export const list = (all: string[]) => [...new Set(all)].join(', ');

export function progress(session: Session): string {
  const ready = [...session.views.values()].filter((v) => (v.quiet || session.isReloading(v)) && v.state !== 'original').length;
  const loading = `Loading the other views: ${ready} of ${5 - session.without.length}`;
  switch (session.phase) {
    case 'starting': return session.takesLong ? TAKES_LONG : 'Starting…';
    case 'loading': return session.takesLong && !session.views.get('original')?.ready ? TAKES_LONG : 'Loading your page…';
    case 'protecting': return 'Blocking saves…';
    case 'going': return 'Going to the same place…';
    case 'simulating': return loading;
    // Never a result before every view has one: "Nothing stood out" would be wrong.
    case 'done': return session.isLoading ? loading : session.isSettled ? summary(session) : 'Server error is still trying…';
    case 'stopped': return '';
  }
}
/** Things to look at. "No effect" only informs. */
export const isCounted = (w: Warning) => w.kind !== 'no-effect';
function summary(session: Session): string {
  if (![...session.facts.values()].some((f) => f.changed.size)) return 'Ready';
  const count = [...session.warnings.values()].flat().filter(isCounted).length;
  if (!count && [...session.views.values()].some((v) => (v.state !== 'original' || !v.seen) && (v.gone || v.lost !== null || session.isRestless(v)))) return 'Not every view could be checked. Look through the views yourself.';
  return count ? `${count} ${count === 1 ? 'thing' : 'things'} to look at` : 'Nothing stood out. Look through the views yourself: only you know if they are right.';
}
