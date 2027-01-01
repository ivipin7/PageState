// Checks every message from a view. The page is not trusted: it may send anything.
import type { State } from '../core/states.ts';
import type { FromView } from '../page/link.ts';

const isText = (v: unknown, max = 2_000): v is string => typeof v === 'string' && v.length <= max;
const isNumber = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 5_000 && v.every((x) => isText(x));

export function readMessage(data: any, code: string, state: State): FromView | null {
  if (typeof data !== 'object' || data === null || data.code !== code || data.state !== state) return null;
  switch (data.type) {
    case 'ready': return { type: 'ready', state };
    case 'quiet': case 'worker': case 'alive': case 'escape': case 'touched': return { type: data.type };
    case 'held': return isTextList(data.notCopied) ? { type: 'held', notCopied: data.notCopied } : null;
    case 'blocked': return isText(data.what) && isText(data.why) ? { type: 'blocked', what: data.what, why: data.why, missed: data.missed === true } : null;
    case 'changed': return isText(data.request) && isTextList(data.fields) ? { type: 'changed', request: data.request, fields: data.fields } : null;
    case 'seen': case 'gave-up': {
      const s = data.seen;
      return s && isTextList(s.lines) && isNumber(s.drawn) && isTextList(s.busy) && isNumber(s.wider) && isText(s.path) ? { type: data.type, seen: { lines: s.lines, drawn: s.drawn, busy: s.busy, wider: s.wider, path: s.path } } : null;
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
