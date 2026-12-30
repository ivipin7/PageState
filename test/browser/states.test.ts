import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { openBoard, startBrowser, text, type Browser } from './harness.ts';

const REACT = `import React, { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client';
const List = ({ orders }) => orders.length ? <ul>{orders.map((o) => <li key={o.id}>{o.title ?? '(no title)'} from {o.seller.city ?? '(no city)'} {o.code}</li>)}</ul> : <p>No orders yet</p>;
const done = () => setTimeout(() => (document.title = 'ready'));`;
const APPS = {
  axios: `${REACT} import axios from 'axios';
    function App() { const [s, set] = useState({}); useEffect(() => { axios.get('/api/orders').then((r) => set({ orders: r.data.data }), (e) => set({ error: e.response?.status })).finally(done); }, []); return <><h1>Orders</h1>{s.orders ? <List orders={s.orders} /> : s.error ? 'Could not load your orders' : 'Loading...'}</>; }
    window.lib = { cancel: async () => { const c = new AbortController(); const p = axios.get('/api/slowthing', { signal: c.signal }).catch((e) => e.code); c.abort(); return p; }, timeout: () => axios.get('/api/orders', { timeout: 200 }).then((r) => r.status, (e) => e.code), save: () => axios.post('/save/axios', { a: 1 }).then((r) => r.status, (e) => e.response?.status) };
    createRoot(document.getElementById('root')).render(<App />); setTimeout(done, 1500);`,
  query: `${REACT} import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
    const get = async () => { const r = await fetch('/api/orders'); if (!r.ok) throw new Error(r.status); return (await r.json()).data; };
    function App() { const q = useQuery({ queryKey: ['orders'], queryFn: get }); return <><h1>Orders</h1>{q.isPending ? 'Loading...' : q.isError ? 'Could not load your orders' : <List orders={q.data} />}</>; }
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>); setTimeout(done, 1000);`,
};
let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer(APPS)]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = server.reads.length = 0; });

const NORMAL = 'Blue ceramic mug from Erode ORD-1 Walnut desk lamp from Salem ORD-2 Linen notebook from Karur ORD-3';

test.each(['/fetch', '/xhr', '/gql', '/axios', '/query'])('six views, one request, and each shows its own state: %s', async (path) => {
  const board = await openBoard(b, server.origin + path);
  expect(server.reads).toHaveLength(1); // the API was asked once for the whole board
  expect(await text(board.view('original'))).toContain(NORMAL);
  expect(await text(board.view('empty'))).toContain('No orders yet');
  expect(await text(board.view('slow'))).toContain('Loading...');
  expect(await text(board.view('long'))).toContain('Blue ceramic mug Blue ceramic mug Blue ceramic mug Donau');
  expect(await text(board.view('missing'))).toContain('Blue ceramic mug from Erode ORD-1 (no title) from (no city) ORD-2 Linen notebook from Karur ORD-3');
  await board.view('error').waitForFunction(() => document.body.innerText.includes('Could not load your orders'), null, { timeout: 12_000 });
  // "Let it finish"
  await board.page.click('#finish');
  await board.view('slow').waitForFunction((t) => document.body.innerText.replace(/\s+/g, ' ').includes(t), NORMAL, { timeout: 5_000 });
  expect(server.reads).toHaveLength(1);
  await board.page.close();
});
