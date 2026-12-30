import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { openApp, openBoard, ready, sleep, startBrowser, text, type Browser } from './harness.ts';

const REACT = `import React, { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client';
const List = ({ orders }) => orders.length ? <ul>{orders.map((o) => <li key={o.id}>{o.title ?? '(no title)'} from {o.seller.city ?? '(no city)'} {o.code}</li>)}</ul> : <p>No orders yet</p>;
const done = () => setTimeout(() => (document.title = 'ready'));`;
const APPS = {
  axios: `${REACT} import axios from 'axios';
    function App() { const [s, set] = useState({}); useEffect(() => { axios.get('/api/orders').then((r) => set({ orders: r.data.data }), (e) => set({ error: e.response?.status })).finally(done); }, []); return <><h1>Orders</h1>{s.orders ? <List orders={s.orders} /> : s.error ? 'Could not load your orders' : 'Loading...'}</>; }
    window.lib = { cancel: async () => { const c = new AbortController(); const p = axios.get('/api/slowthing', { signal: c.signal }).catch((e) => e.code); c.abort(); return p; }, timeout: () => axios.get('/api/orders', { timeout: 200 }).then((r) => r.status, (e) => e.code), save: () => axios.post('/save/axios', { a: 1 }).then((r) => r.status, (e) => e.response?.status) };
    createRoot(document.getElementById('root')).render(<App />); setTimeout(done, 1500);`,
};
let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer(APPS)]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = server.reads.length = 0; });

const NORMAL = 'Blue ceramic mug from Erode ORD-1 Walnut desk lamp from Salem ORD-2 Linen notebook from Karur ORD-3';

test('cancelled requests, timeouts and a failed save behave as in real life (axios)', async () => {
  const board = await openBoard(b, `${server.origin}/axios`);
  const run = (state: any, name: string) => board.view(state).evaluate((n) => (window as any).lib[n](), name);
  expect(await run('slow', 'cancel')).toBe('ERR_CANCELED');
  expect(await run('slow', 'timeout')).toBe('ECONNABORTED');
  expect(await run('empty', 'timeout')).toBe(200);
  expect(await run('empty', 'save')).toBe(200);
  expect(await run('error', 'save')).toBe(500);
  expect(server.writes).toEqual([]);
  await board.page.close();
});

test('a new read is asked once, changed, and shared with the other views', async () => {
  const board = await openBoard(b, `${server.origin}/fetch`);
  const more = (state: any) => board.view(state).evaluate(async () => { const r = await fetch('/api/more'); return { status: r.status, url: r.url, body: await r.json() }; });
  server.reads.length = 0;
  expect(await more('missing')).toMatchObject({ status: 200, url: `${server.origin}/api/more`, body: { total: 2, data: [{ title: 'Blue ceramic mug' }, { title: null }] } });
  await sleep(200);
  expect((await more('empty')).body).toEqual({ data: [], total: 0 });
  expect((await more('error')).status).toBe(500);
  expect(server.reads).toEqual(['/api/more']);
  await board.page.close();
});

test('an answer takes as long as the real one did', async () => {
  const board = await openBoard(b, `${server.origin}/fetch`);
  const time = (state: any) => board.view(state).evaluate(async () => { const t = performance.now(); const r = await fetch('/api/unhurried'); await r.text(); return [r.status, performance.now() - t] as const; });
  await time('original'); await sleep(200);
  server.reads.length = 0;
  for (const [state, status] of [['empty', 200], ['error', 500], ['long', 200]] as const) { const [got, took] = await time(state); expect(got).toBe(status); expect(took).toBeGreaterThan(350); expect(took).toBeLessThan(1200); }
  expect(server.reads).toEqual([]);
  await board.page.close();
});

test("the framework's own files are never changed", async () => {
  const board = await openBoard(b, `${server.origin}/fetch`);
  for (const state of ['empty', 'slow', 'error', 'long', 'missing'] as const) {
    expect(await board.view(state).evaluate(async () => (await fetch('/_next/static/development/_devMiddlewareManifest.json')).json())).toEqual([{ regexp: '^/orders$', name: 'Every order page' }]);
  }
  await board.page.close();
});

test('a new question asked with POST is not sent, and is reported', async () => {
  const board = await openBoard(b, `${server.origin}/gql`);
  server.reads.length = 0;
  expect(await board.view('empty').evaluate(() => (window as any).askNew())).toBe('{"data":null}');
  expect(await board.blocked('empty')).toContain('POST /graphql');
  expect(server.reads).toEqual([]);
  await board.page.close();
});

test('views that reload by themselves keep their state and their protection', async () => {
  const url = `${server.origin}/fetch`; await openApp(b, url);
  const board = await openBoard(b, url);
  server.writes.length = 0;
  for (const state of ['empty', 'original'] as const) {
    await board.view(state).evaluate(() => { document.title = 'old'; setTimeout(() => location.reload()); });
    await sleep(700); await ready(board.view(state));
  }
  await sleep(300);
  expect(await text(board.view('empty'))).toContain('No orders yet');
  expect(await text(board.view('original'))).toContain(NORMAL);
  await board.view('original').evaluate(() => (window as any).saves.fetch());
  expect(server.writes).toEqual([]);
  await board.page.close();
});
