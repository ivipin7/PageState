// What was found on the page: its data requests, and the fields that Missing data can empty.
import type { Recorded } from '../core/match.ts';
import { isRead, requestName, whyOff } from '../core/requests.ts';
import { changeAnswer } from '../core/states.ts';
import type { Choices } from './session.ts';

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

const known = new WeakMap<Recorded, string[]>();
function fieldsOf(a: Recorded): string[] {
  let fields = known.get(a);
  if (!fields) { try { fields = a.text ? changeAnswer('missing', JSON.parse(a.text)).fields : []; } catch { fields = []; } known.set(a, fields); }
  return fields;
}
/** Fields in requests that are switched on. A field that the user switched off stays in the list. */
export function findFields(answers: readonly Recorded[], choices: Choices): { field: string; emptied: boolean }[] {
  const on = new Set(findRequests(answers, choices).filter((f) => f.on).map((f) => f.name));
  const fields = new Set(answers.filter((a) => on.has(requestName(a.method, a.url, a.body))).flatMap(fieldsOf));
  return [...fields].sort().map((field) => ({ field, emptied: !choices.skip.includes(field) }));
}
