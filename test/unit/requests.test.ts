import { expect, test } from 'vitest';
import { decide, isJson, isLogout, requestName, whyOff, type Situation } from '../../src/core/requests.ts';
import { Recording, type Recorded } from '../../src/core/match.ts';
import { STATES } from '../../src/core/states.ts';

const at = (path: string) => `http://localhost:5173${path}`;
const ask = (s: Partial<Situation>) => decide({ state: 'empty', protectedNow: true, method: 'GET', url: at('/api/orders'), recorded: 'data', on: true, ...s });

test.each(['/logout', '/api/logout/', '/auth/v1/logout?scope=global', '/log-out', '/sign_out', '/api/auth/signout', '/logoff', '/user-logout', '/LogOut#x'])('logout: %s', (p) => expect(isLogout(at(p))).toBe(true));
test.each(['/src/LogoutButton.tsx', '/logout.js', '/logout/reason', '/about?next=/logout', '/blog/how-to-logout-users', '/dialogout'])('not a logout: %s', (p) => expect(isLogout(at(p))).toBe(false));

test('a write without a recorded answer is never sent, in any protected view', () => {
  for (const state of STATES) for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'PURGE']) for (const on of [true, false]) expect(ask({ state, method, on, recorded: null })).toBe('block');
});
test('no request that could change data ever goes out of a protected view', () => {
  for (const state of STATES) for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const on of [true, false]) for (const recorded of ['data', 'other', null] as const) expect(['native', 'ask']).not.toContain(ask({ state, method, on, recorded }));
});
test('logging out is blocked even while Original loads', () => {
  for (const state of STATES) for (const method of ['GET', 'POST']) expect(ask({ state, method, url: at('/api/logout'), protectedNow: false })).toBe('block');
});
test('Original loads normally, then only reads go out', () => {
  expect(ask({ state: 'original', protectedNow: false, method: 'POST', recorded: null })).toBe('native');
  expect(ask({ state: 'original' })).toBe('native');
  expect(ask({ state: 'original', method: 'POST', recorded: 'data' })).toBe('recorded');
});
test('each state answers in its own way', () => {
  expect(ask({ state: 'slow' })).toBe('wait');
  expect(ask({ state: 'error' })).toBe('fail');
  for (const state of ['empty', 'long', 'missing'] as const) { expect(ask({ state })).toBe('changed'); expect(ask({ state, recorded: null })).toBe('ask'); }
});
test('Slow and Server error also apply to a read that was not recorded', () => {
  expect(ask({ state: 'slow', recorded: null })).toBe('wait');
  expect(ask({ state: 'error', recorded: null })).toBe('fail');
});
test('a request that is switched off gets the normal answer', () => {
  for (const state of ['empty', 'slow', 'error', 'long', 'missing'] as const) expect(ask({ state, on: false })).toBe('recorded');
});
test('something that is not data is passed on', () => expect(ask({ state: 'error', recorded: 'other' })).toBe('native'));

test.each([['/locales/en.json', 'Translations'], ['/api/config', 'Settings and feature flags'], ['/api/me', 'Who is logged in'], ['/identitytoolkit.googleapis.com/v1/accounts:lookup?key=k', 'Who is logged in'], ['/v1/accounts:signInWithPassword', 'Login'], ['/auth/v1/token?grant_type=refresh', 'Login'], ['/api/renew', 'Login'], ['/auth/refresh', 'Login'], ['/refresh_token', 'Login'], ['/api/refreshToken', 'Login'], ['/csrf-token', 'Login'], ['/sign-in', 'Login'], ['/_next/static/development/_devMiddlewareManifest.json', 'Framework files'], ['/shop/_next/static/x.json', 'Framework files'], ['/_nuxt/builds/latest.json', 'Framework files'], ['/_app/version.json', 'Framework files'], ['/static/main.1a2b.hot-update.json', 'Framework files'], ['/__webpack_hmr', 'Framework files'], ['/_next/data/abc/orders.json', null], ['/orders/__data.json', null], ['/_app/orders', null], ['/api/tokens', null], ['/api/sessions', null], ['/api/news', null], ['/api/orders', null], ['/api/menu', null]])('switched off at the start: %s', (p, why) => expect(whyOff(at(p))).toBe(why));
test('tracking on another domain', () => expect(whyOff('https://www.google-analytics.com/g/collect')).toBe('Tracking'));
test('request names', () => {
  expect(requestName('GET', at('/api/orders?page=2'))).toBe('GET /api/orders');
  expect(requestName('POST', at('/graphql'), '{"operationName":"Orders","query":"query Orders { id }"}')).toBe('POST /graphql Orders');
});
test('JSON answers', () => { expect(isJson('application/json; charset=utf-8')).toBe(true); expect(isJson('application/problem+json')).toBe(true); expect(isJson('text/html')).toBe(false); });

const rec = (url: string, text: string, method = 'GET', body = ''): Recorded => ({ method, url: at(url), body, status: 200, statusText: 'OK', headers: [], text });
test('matching: same address, ignoring only the parts that prevent caching', () => {
  const r = new Recording(); r.add(rec('/api/orders?page=1&_=111', 'one'));
  expect(r.find({ method: 'GET', url: at('/api/orders?page=1&_=222'), body: '' })?.text).toBe('one');
  expect(r.find({ method: 'GET', url: at('/api/orders?page=2'), body: '' })).toBeNull();
  expect(r.find({ method: 'POST', url: at('/api/orders?page=1'), body: '' })).toBeNull();
});
test('matching: a login is found by its address, because every renewal sends another token', () => {
  const r = new Recording(); r.add(rec('/api/renew', 'one', 'POST', 'token-1')); r.add(rec('/api/renew', 'two', 'POST', 'token-2')); r.add(rec('/api/renew', 'one again', 'POST', 'token-1'));
  expect(r.newestFor('POST', at('/api/renew'))?.text).toBe('one again');
  expect(r.newestFor('POST', at('/api/other'))).toBeNull();
});
test('matching: the body counts, and the newest answer wins', () => {
  const r = new Recording(); r.add(rec('/graphql', 'a', 'POST', 'A')); r.add(rec('/graphql', 'b', 'POST', 'B')); r.add(rec('/graphql', 'a2', 'POST', 'A'));
  expect(r.find({ method: 'POST', url: at('/graphql'), body: 'A' })?.text).toBe('a2');
  expect(r.find({ method: 'POST', url: at('/graphql'), body: 'B' })?.text).toBe('b');
  expect(r.all()).toHaveLength(2);
});
