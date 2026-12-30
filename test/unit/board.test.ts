// What the board lists and says, without a browser.
import { expect, test } from 'vitest';
import type { State } from '../../src/core/states.ts';
import type { Recorded } from '../../src/core/match.ts';
import { findFields, findRequests, findTexts } from '../../src/board/found.ts';
import { noteFor } from '../../src/board/text.ts';

const answer = (method: string, path: string, data: unknown, more: Partial<Recorded> = {}): Recorded => ({ method, url: `http://localhost:3000${path}`, body: null, status: 200, statusText: 'OK', headers: [], text: data === null ? null : JSON.stringify(data), ...more }) as Recorded;
const none = { requests: {}, skip: [] };
const people = { people: [{ name: 'Mira Sol', town: 'Old Harbour' }, { name: 'Jon Vale', town: 'New Bridge' }] };

test('requests: data only, once each, and the ones that start switched off come last', () => {
  const answers = [answer('GET', '/api/auth/session', { user: 'Mira Sol' }), answer('GET', '/api/people', people), answer('GET', '/api/people', people), answer('GET', '/logo.png', null), answer('GET', '/_next/static/manifest.json', { a: 'b c' }), answer('GET', '/api/big', null, { tooLarge: true }), answer('GET', '/api/down', null, { status: 0 })];
  const found = findRequests(answers, none);
  expect(found.map((f) => f.name)).toEqual(['GET /api/big', 'GET /api/down', 'GET /api/people', 'GET /api/auth/session']);
  expect(found.map((f) => f.on)).toEqual([true, true, true, false]);
  expect(findRequests(answers, { requests: { 'GET /api/people': false, 'GET /api/auth/session': true }, skip: [] }).map((f) => f.on)).toEqual([true, true, false, true]);
});

test('fields: only from requests that are on, and a field that was switched off stays in the list', () => {
  const answers = [answer('GET', '/api/people', people), answer('GET', '/page', null)];
  expect(findFields(answers, none)).toEqual([{ field: 'people[].name', emptied: true }, { field: 'people[].town', emptied: true }]);
  expect(findFields(answers, { requests: {}, skip: ['people[].name'] })).toEqual([{ field: 'people[].name', emptied: false }, { field: 'people[].town', emptied: true }]);
  expect(findFields(answers, { requests: { 'GET /api/people': false }, skip: [] })).toEqual([]);
});

test('texts: the values that a state changed', () => {
  const answers = [answer('GET', '/api/people', people), answer('GET', '/api/me', { name: 'Someone Else' })];
  expect(findTexts(answers, none, 'missing')).toEqual(['Jon Vale', 'New Bridge']);
  expect(findTexts(answers, { requests: {}, skip: ['people[].name'] }, 'missing')).toEqual(['New Bridge']);
  expect(findTexts(answers, none, 'error')).toEqual(['Mira Sol', 'Old Harbour', 'Jon Vale', 'New Bridge']);
});

test('a view says the most important thing only', () => {
  const view = (state: State, more: object = {}) => ({ state, ready: true, quiet: true, gone: false, released: false, blocked: [], changed: new Map([['GET /api/people', ['people[].name']]]), ...more });
  const say = (state: State, more: object = {}, session: object = {}, original: object = {}) => noteFor({ open: null, isProtected: true, isTrying: () => false, without: [], views: new Map([['original', view('original', original)], [state, view(state, state === 'original' ? { ...original, ...more } : more)]]), ...session } as any, state)?.text ?? null;
  const save = (what: string, early: boolean, byUser = !early) => ({ what, why: 'It may change data', early, byUser });
  expect(say('long')).toBe(null);
  expect(say('original', {}, { open: 'original', isProtected: false })).toBe('One moment. Saving is not blocked yet.');
  expect(say('long', { blocked: [save('POST /a', false), save('POST /b', false)] })).toBe('Not sent: POST /b');
  expect(say('empty', { changed: new Map() })).toBe('This page has no lists, so Empty changes nothing here.');
  expect(say('empty', { changed: new Map(), quiet: false })).toBe(null);
  expect(say('error', { changed: new Map() })).toBe(null); // an error needs nothing to change
  expect(say('long', { ready: false, gone: true })).toBe('Could not simulate this state.');
  expect(say('long', { gone: true, changed: new Map() })).toBe('This view left your app.');
  expect(say('missing', {}, { without: ['missing'] })).toBe('Left out, because it froze the board.');
  // A page that asks for something new while it loads may look wrong. What Original asks too is normal.
  expect(say('empty', { blocked: [save('POST /api/search', true)] })).toBe('This view asked for something new, so part of it may look wrong.');
  expect(say('empty', { blocked: [save('POST /api/seen', true)] }, {}, { blocked: [save('POST /api/seen', true)] })).toBe(null);
  // Small reports that a page sends by itself are not worth a line, but what the user saves is.
  expect(say('long', { blocked: [save('POST /a', false), save('POST /log', false, false)] })).toBe('Not sent: POST /a');
  expect(say('error', {}, { isTrying: () => true })).toBe('Still trying…');
});
