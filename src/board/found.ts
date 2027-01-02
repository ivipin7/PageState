// What was found on the page: its data requests, and the fields that Missing data can empty.
import type { Recorded } from '../core/match.ts';
import { isRead, requestName, whyOff } from '../core/requests.ts';
import { changeAnswer, type State } from '../core/states.ts';
import { skippedIn, type Choices, type FieldState, type View } from './session.ts';

export interface Found { name: string; on: boolean; why: string | null }

export function findRequests(answers: readonly Recorded[], choices: Choices): Found[] {
  const found = new Map<string, Found>();
  for (const a of answers) {
    if (isRead(a.method) && a.text === null && !a.tooLarge && a.status !== 0) continue; // an image, or a piece of HTML
    const why = whyOff(a.url), name = requestName(a.method, a.url, a.body);
    if (why === 'Framework files') continue;
    found.set(name, { name, why, on: choices.requests[name] ?? why === null });
  }
  return [...found.values()].sort((a, b) => Number(a.why !== null) - Number(b.why !== null) || a.name.localeCompare(b.name));
}

const known = { missing: new WeakMap<Recorded, string[]>(), long: new WeakMap<Recorded, string[]>() };
function fieldsOf(a: Recorded, state: FieldState): string[] {
  let fields = known[state].get(a);
  if (!fields) { try { fields = a.text ? changeAnswer(state, JSON.parse(a.text)).fields : []; } catch { fields = []; } known[state].set(a, fields); }
  return fields;
}
/** Fields in requests that are switched on. A field that the user switched off stays in the list. */
export function findFields(answers: readonly Recorded[], choices: Choices, state: FieldState): { field: string; on: boolean }[] {
  const on = new Set(findRequests(answers, choices).filter((f) => f.on).map((f) => f.name));
  const fields = new Set(answers.filter((a) => on.has(requestName(a.method, a.url, a.body))).flatMap((a) => fieldsOf(a, state)));
  const skipped = skippedIn(choices, state);
  return [...fields].sort().map((field) => ({ field, on: !skipped.includes(field) }));
}

/** The values that a state changed. For the states without text changes: every value it could have changed. */
export function findTexts(answers: readonly Recorded[], choices: Choices, state: State): string[] {
  const on = new Set(findRequests(answers, choices).filter((f) => f.on).map((f) => f.name));
  const texts = new Set<string>();
  for (const a of answers) {
    if (!a.text || !on.has(requestName(a.method, a.url, a.body))) continue;
    try { for (const t of changeAnswer(state === 'missing' ? 'missing' : 'long', JSON.parse(a.text), skippedIn(choices, state)).texts) texts.add(t.replace(/\s+/g, ' ').trim()); } catch { /* not data */ }
  }
  return [...texts].filter((t) => t.length > 1);
}

/** What a view asked for while it loaded, and got no real answer to. So part of the view may look wrong because of PageStates. */
export function askedForMore(views: ReadonlyMap<State, Pick<View, 'blocked'>>, state: State): string[] {
  // Original loads like a normal refresh, but the clicks are repeated only when saving is blocked. Some sections ask for their data with a POST.
  if (state === 'original') return (views.get(state)?.blocked ?? []).filter((b) => b.onTheWay && b.missed).map((b) => b.what);
  const inOriginal = new Set(views.get('original')?.blocked.map((b) => b.what));
  return (views.get(state)?.blocked ?? []).filter((b) => b.early && b.missed && !inOriginal.has(b.what)).map((b) => b.what);
}
