// Turns a normal answer into an empty, long or missing one. Plain functions, no browser code.
import { isReadable } from './fields.ts';

export const STATES = ['original', 'empty', 'slow', 'error', 'long', 'missing'] as const;
export type State = (typeof STATES)[number];
export type Json = null | boolean | number | string | Json[] | { [name: string]: Json };
/** `texts` are the values that were changed, as they were before. */
export interface Changed { json: Json; fields: string[]; texts: string[] }

const COUNT = /^(total|count|size|length|hits|nbHits|results)$|(Total|Count|_total|_count)$|^(total|num)[A-Z_]/;
export const LONG_WORD = 'Donaudampfschifffahrtsgesellschaftskapit';

const isObject = (v: Json): v is { [name: string]: Json } => typeof v === 'object' && v !== null && !Array.isArray(v);
const join = (path: string, name: string) => (path ? `${path}.${name}` : name);

function empty(value: Json, path: string, fields: Set<string>, nextToList: boolean): Json {
  if (Array.isArray(value)) {
    if (value.length) fields.add(path || '[]');
    return [];
  }
  if (!isObject(value)) return value;
  const hasList = Object.values(value).some(Array.isArray);
  return Object.fromEntries(Object.entries(value).map(([name, v]) => {
    if (typeof v === 'number' && v !== 0 && (hasList || nextToList) && COUNT.test(name)) return [name, 0];
    // Totals often sit one level down, as in { data: [...], meta: { total: 3 } }.
    return [name, empty(v, join(path, name), fields, hasList)];
  }));
}

function changeText(value: Json, path: string, name: string, fields: Set<string>, texts: Set<string>, skip: Set<string>, splitLists: boolean, change: (text: string) => Json): Json {
  if (Array.isArray(value)) {
    const inner = `${path}[]`;
    const split = splitLists && value.length > 1;
    // In Missing data, the 1st, 3rd, 5th item stay as they are. Only the outermost list is split.
    return value.map((v, i) => (split && i % 2 === 0 ? v : changeText(v, inner, name, fields, texts, skip, false, change)));
  }
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([n, v]) => [n, changeText(v, join(path, n), n, fields, texts, skip, splitLists, change)]));
  if (!isReadable(name, value) || skip.has(path)) return value;
  fields.add(path); texts.add(value);
  return change(value);
}

/** Changes one answer. `fields` lists what was changed, so an empty list means "nothing to change here". */
export function changeAnswer(state: 'empty' | 'long' | 'missing', json: Json, skip: Iterable<string> = []): Changed {
  const fields = new Set<string>(), texts = new Set<string>();
  const skipped = new Set(skip);
  const result = state === 'empty' ? empty(json, '', fields, false)
    : state === 'long' ? changeText(json, '', '', fields, texts, skipped, false, (text) => `${text} ${text} ${text} ${LONG_WORD}`)
    : changeText(json, '', '', fields, texts, skipped, true, () => null);
  return { json: result, fields: [...fields], texts: [...texts] };
}

/** Is there anything in this answer that a page would show? An answer such as {"ok":true} only says that it worked. */
export function holdsPageData(text: string | null): boolean {
  if (!text) return false;
  let json: Json;
  try { json = JSON.parse(text); } catch { return false; }
  return changeAnswer('empty', json).fields.length > 0 || changeAnswer('long', json).fields.length > 0;
}
