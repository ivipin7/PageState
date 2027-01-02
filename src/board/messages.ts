// Checks every message from a view. The page is not trusted: it may send anything.
import type { State } from '../core/states.ts';
import type { FromView } from '../page/link.ts';
import { MAX_NAME, MAX_PATH, MAX_STEPS, type Step } from '../page/steps.ts';
import type { Seen } from '../core/warnings.ts';

const isText = (v: unknown, max = 2_000): v is string => typeof v === 'string' && v.length <= max;
const isNumber = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 5_000 && v.every((x) => isText(x));

function readSeen(s: any): Seen | null {
  return s && isTextList(s.lines) && isNumber(s.drawn) && isTextList(s.busy) && isNumber(s.wider) && isText(s.path) && isTextList(s.titles) && isTextList(s.chosen) ? { lines: s.lines, drawn: s.drawn, busy: s.busy, wider: s.wider, path: s.path, titles: s.titles, chosen: s.chosen } : null;
}
/** Clicks that a page reported, or null when they are not what they should be. */
export function readSteps(all: unknown): Step[] | null {
  const isStep = (s: any) => s && isText(s.kind, MAX_NAME) && s.kind !== '' && isText(s.name, MAX_NAME) && isText(s.id, MAX_NAME) && isText(s.path, MAX_PATH) && isNumber(s.nth) && isNumber(s.of);
  return Array.isArray(all) && all.length <= MAX_STEPS && all.every(isStep) ? all.map(({ kind, name, id, path, nth, of }) => ({ kind, name, id, path, nth, of })) : null;
}

export function readMessage(data: any, code: string, state: State): FromView | null {
  if (typeof data !== 'object' || data === null || data.code !== code || data.state !== state) return null;
  switch (data.type) {
    case 'ready': return { type: 'ready', state };
    case 'quiet': case 'worker': case 'alive': case 'escape': case 'touched': return { type: data.type };
    case 'held': return isTextList(data.notCopied) ? { type: 'held', notCopied: data.notCopied } : null;
    case 'blocked': return isText(data.what) && isText(data.why) ? { type: 'blocked', what: data.what, why: data.why, missed: data.missed === true } : null;
    case 'changed': return isText(data.request) && isTextList(data.fields) ? { type: 'changed', request: data.request, fields: data.fields } : null;
    case 'seen': case 'gave-up': { const seen = readSeen(data.seen); return seen && { type: data.type, seen }; }
    case 'arrived': { const seen = readSeen(data.seen); return seen && (data.missing === null || isText(data.missing, MAX_NAME)) ? { type: 'arrived', missing: data.missing, seen } : null; }
    case 'where': {
      const w = data.where, steps = readSteps(w?.steps);
      return steps && isText(w.address, 100_000) && URL.canParse(w.address) && isText(w.at, 10_000) ? { type: 'where', where: { address: w.address, steps, at: w.at } } : null;
    }
    case 'error': {
      const e = data.error;
      return e && ['uncaught', 'rejected', 'logged'].includes(e.how) && isText(e.name) && isText(e.text) ? { type: 'error', error: { how: e.how, name: e.name, text: e.text } } : null;
    }
    case 'recorded': {
      const a = data.answer;
      const fine = a && isText(a.method, 20) && isText(a.url, 100_000) && URL.canParse(a.url) && typeof a.body === 'string' && Number.isInteger(a.status) && typeof a.statusText === 'string'
        && (a.text === null || typeof a.text === 'string') && Array.isArray(a.headers) && a.headers.every((h: unknown) => Array.isArray(h) && h.length === 2 && h.every((x) => typeof x === 'string'));
      return fine ? { type: 'recorded', answer: { method: a.method, url: a.url, body: a.body, status: a.status, statusText: a.statusText, headers: a.headers, text: a.text, ...(a.tooLarge === true ? { tooLarge: true } : {}), ...(Number.isFinite(a.took) ? { took: a.took } : {}) } } : null;
    }
    default: return null;
  }
}
