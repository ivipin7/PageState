// What the board lists and says, without a browser.
import { expect, test } from 'vitest';
import type { State } from '../../src/core/states.ts';
import type { Recorded } from '../../src/core/match.ts';
import { askedForMore, findFields, findRequests, findTexts } from '../../src/board/found.ts';
import { readMessage, readSteps } from '../../src/board/messages.ts';
import { noteFor, progress } from '../../src/board/text.ts';

const answer = (method: string, path: string, data: unknown, more: Partial<Recorded> = {}): Recorded => ({ method, url: `http://localhost:3000${path}`, body: null, status: 200, statusText: 'OK', headers: [], text: data === null ? null : JSON.stringify(data), ...more }) as Recorded;
const none = { requests: {}, skip: [], keepShort: [] };
const people = { people: [{ name: 'Mira Sol', town: 'Old Harbour' }, { name: 'Jon Vale', town: 'New Bridge' }] };

test('requests: data only, once each, and the ones that start switched off come last', () => {
  const answers = [answer('GET', '/api/auth/session', { user: 'Mira Sol' }), answer('GET', '/api/people', people), answer('GET', '/api/people', people), answer('GET', '/logo.png', null), answer('GET', '/_next/static/manifest.json', { a: 'b c' }), answer('GET', '/api/big', null, { tooLarge: true }), answer('GET', '/api/down', null, { status: 0 })];
  const found = findRequests(answers, none);
  expect(found.map((f) => f.name)).toEqual(['GET /api/big', 'GET /api/down', 'GET /api/people', 'GET /api/auth/session']);
  expect(found.map((f) => f.on)).toEqual([true, true, true, false]);
  expect(findRequests(answers, { ...none, requests: { 'GET /api/people': false, 'GET /api/auth/session': true } }).map((f) => f.on)).toEqual([true, true, false, true]);
});

test('fields: only from requests that are on, and a field that was switched off stays in the list', () => {
  const answers = [answer('GET', '/api/people', people), answer('GET', '/page', null)];
  const both = (name: boolean, town: boolean) => [{ field: 'people[].name', on: name }, { field: 'people[].town', on: town }];
  for (const state of ['missing', 'long'] as const) expect(findFields(answers, none, state)).toEqual(both(true, true));
  expect(findFields(answers, { ...none, requests: { 'GET /api/people': false } }, 'missing')).toEqual([]);
  // Missing data and Long text each have their own list.
  const choices = { ...none, skip: ['people[].name'], keepShort: ['people[].town'] };
  expect(findFields(answers, choices, 'missing')).toEqual(both(false, true));
  expect(findFields(answers, choices, 'long')).toEqual(both(true, false));
});

test('texts: the values that a state changed', () => {
  const answers = [answer('GET', '/api/people', people), answer('GET', '/api/me', { name: 'Someone Else' })];
  expect(findTexts(answers, none, 'missing')).toEqual(['Jon Vale', 'New Bridge']);
  expect(findTexts(answers, { ...none, skip: ['people[].name'] }, 'missing')).toEqual(['New Bridge']);
  expect(findTexts(answers, { ...none, keepShort: ['people[].name'] }, 'long')).toEqual(['Old Harbour', 'New Bridge']);
  expect(findTexts(answers, none, 'error')).toEqual(['Mira Sol', 'Old Harbour', 'Jon Vale', 'New Bridge']);
});

test('a view says the most important thing only', () => {
  const view = (state: State, more: object = {}) => ({ state, ready: true, quiet: true, gone: false, lost: null, released: false, blocked: [], changed: new Map([['GET /api/people', ['people[].name']]]), ...more });
  const say = (state: State, more: object = {}, session: object = {}, original: object = {}) => {
    const views = new Map([['original', view('original', original)], [state, view(state, state === 'original' ? { ...original, ...more } : more)]]);
    return noteFor({ open: null, isProtected: true, isTrying: () => false, isRestless: () => false, isReloading: () => false, without: [], views, facts: views, ...session } as any, state)?.text ?? null;
  };
  const save = (what: string, early: boolean, byUser = !early) => ({ what, why: 'It may change data', missed: true, early, byUser });
  expect(say('long')).toBe(null);
  expect(say('original', {}, { open: 'original', isProtected: false })).toBe('One moment. Saving is not blocked yet.');
  expect(say('long', { blocked: [save('POST /a', false), save('POST /b', false)] })).toBe('Not sent: POST /b');
  expect(say('empty', { changed: new Map() })).toBe('This page has no lists, so Empty changes nothing here.');
  expect(say('empty', { changed: new Map(), quiet: false })).toBe(null);
  // While a page loads again, what was said about it stays.
  expect(say('empty', { quiet: false }, { isReloading: () => true, facts: new Map([['original', view('original')], ['empty', view('empty', { changed: new Map() })]]) })).toBe('This page has no lists, so Empty changes nothing here.');
  expect(say('error', { changed: new Map() })).toBe(null); // an error needs nothing to change
  expect(say('long', { ready: false, gone: true })).toBe('Could not simulate this state.');
  expect(say('long', { gone: true, changed: new Map() })).toBe('This view left your app.');
  expect(say('missing', {}, { without: ['missing'] })).toBe('Left out, because it froze the board.');
  // A page that asks for something new while it loads may look wrong. What Original asks too is normal.
  expect(say('empty', { blocked: [save('POST /api/search', true)] })).toBe('This view asked for something new, so part of it may look wrong.');
  expect(say('empty', { changed: new Map(), blocked: [save('POST /api/search', true)] })).toBe('This view asked for something new, so part of it may look wrong.');
  expect(say('empty', { blocked: [save('POST /api/seen', true)] }, {}, { blocked: [save('POST /api/seen', true)] })).toBe(null);
  // Small reports that a page sends by itself are not worth a line, but what the user saves is.
  expect(say('long', { blocked: [save('POST /a', false), save('POST /log', false, false)] })).toBe('Not sent: POST /a');
  expect(say('error', {}, { isTrying: () => true })).toBe('Still trying…');
  expect(say('error', { quiet: false }, { isRestless: () => true })).toBe('This view keeps loading, so it could not be checked.');
  // A stopped worker is worth a line in Original only, and a save comes first.
  const worker = { ...save('Background worker', true), missed: false };
  expect(say('original', { blocked: [worker] })).toBe('This app uses a web worker, which is stopped here.');
  expect(say('original', { blocked: [worker, save('POST /a', false)] })).toBe('Not sent: POST /a');
  expect(say('long', { blocked: [worker] })).toBe(null);
});

test('the board says so when it could not check every view', () => {
  const say = (more: object = {}, found: object[] = []) => {
    const views = new Map(['original', 'empty'].map((state) => [state, { state, quiet: true, gone: false, lost: null, changed: new Map([['GET /api/people', ['people']]]), ...(state === 'empty' ? more : {}) }]));
    return progress({ phase: 'done', isLoading: false, isSettled: true, isRestless: (v: any) => !v.quiet, isReloading: () => false, without: [], views, facts: views, warnings: new Map([['empty', found]]) } as any);
  };
  expect(say()).toContain('Nothing stood out.');
  expect(say({}, [{ kind: 'blank' }])).toBe('1 thing to look at');
  expect(say({ quiet: false })).toContain('Not every view could be checked.'); // loads itself again and again
  expect(say({ gone: true })).toContain('Not every view could be checked.'); // left the app
});

test('only a missing answer makes a view doubtful, not a report that was blocked', () => {
  const blocked = (what: string, missed: boolean) => ({ what, why: 'It may change data', missed, early: true, byUser: false });
  const ask = (...all: ReturnType<typeof blocked>[]) => askedForMore(new Map([['original', { blocked: [] }], ['empty', { blocked: all }]]), 'empty');
  expect(ask(blocked('POST /track', false))).toEqual([]);
  expect(ask(blocked('POST /track', false), blocked('POST /api/search', true))).toEqual(['POST /api/search']);
});

test('clicks that a page reports are checked, because the page is not trusted', () => {
  const step = { kind: 'button', name: 'Settings', id: '', path: 'button nav body html', nth: 0, of: 1 };
  expect(readSteps([{ ...step, more: 'x' }])).toEqual([step]);
  expect(readSteps([])).toEqual([]);
  for (const bad of [null, {}, 'Settings', [null], [{ ...step, kind: '' }], [{ ...step, name: 5 }], [{ ...step, name: 'x'.repeat(101) }], [{ ...step, path: null }], [{ ...step, nth: -1 }], Array(13).fill(step)]) expect(readSteps(bad), JSON.stringify(bad)?.slice(0, 60)).toBe(null);
  const where = (more: object) => readMessage({ type: 'where', code: 'c', state: 'slow', where: { address: 'http://localhost:1/', steps: [step], at: '["Settings"]', ...more } }, 'c', 'slow');
  expect(where({})).toMatchObject({ where: { steps: [step] } });
  expect([where({ address: 'nowhere' }), where({ steps: 1 }), where({ at: 1 })]).toEqual([null, null, null]);
});

test('a view that did not get to the same place says which button was missing', () => {
  const view = { state: 'slow', ready: true, quiet: true, gone: false, lost: 'Settings', released: false, blocked: [], changed: new Map() };
  const session = { open: null, isProtected: true, isTrying: () => false, isRestless: () => false, isReloading: () => false, without: [], views: new Map([['slow', view]]), facts: new Map([['slow', view]]) } as any;
  expect(noteFor(session, 'slow')?.text).toBe('Could not get to the same place: “Settings” was not there.');
});
