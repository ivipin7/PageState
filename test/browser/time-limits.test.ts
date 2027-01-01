// Apps that stop waiting for their data after a while. In Slow the data never comes, so there they always do.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { forgetChoices, openBoard, sleep, startBrowser, text, warnings, type Board, type Browser } from './harness.ts';

const LIMIT = 6_000;
/** The address says how the page waits, and what it forgets to say: nothing, `late` (after its time limit) or `broken` (after an error). */
const APPS = { orders: `import React, { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client'; import axios from 'axios';
  const [how, forgets] = location.search.slice(1).split(',');
  const read = async (signal) => { const r = await fetch('/api/orders', { signal }); if (!r.ok) throw new Error('Status ' + r.status); return (await r.json()).data; };
  const ask = {
    axios: () => axios.get('/api/orders', { timeout: ${LIMIT} }).then((r) => r.data.data),
    short: () => axios.get('/api/orders', { timeout: 700 }).then((r) => r.data.data),
    signal: () => read(AbortSignal.timeout(${LIMIT})),
    own: (c) => { setTimeout(() => c.abort(), ${LIMIT}); return read(c.signal); },
  }[how];
  function Orders() {
    const [orders, set] = useState(null), [failed, fail] = useState(false);
    useEffect(() => {
      let isOld = false; const c = new AbortController();
      ask(c).then(set, (e) => { if (isOld) return; console.error('Orders:', e); const isLate = /time|abort/i.test(e.name + e.message); if (forgets !== (isLate ? 'late' : 'broken')) fail(true); }).finally(() => setTimeout(() => (document.title = 'ready')));
      return () => { isOld = true; c.abort(); };
    }, []);
    return <><h1>Orders</h1>{failed ? <p>Your orders did not load. Try again later.</p> : !orders ? <p>Loading orders</p> : orders.length ? <><p>Newest first</p><p>Ready to send</p><p>All paid</p><ul>{orders.map((o) => <li key={o.id}>{o.title ?? 'No title'} from {o.seller.city ?? 'no city'} {o.code}</li>)}</ul></> : <p>No orders yet</p>}</>;
  }
  function App() { const [n, set] = useState(0); window.startAgain = () => set(n + 1); return <Orders key={n} />; }
  createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);` };

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer(APPS)]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => forgetChoices(b));

/** Every result that the board shows from now on, until some time after the app stopped waiting in Slow. */
async function resultsAfterTheLimit(board: Board) {
  const said = new Set<string>(), slow = () => board.page.evaluate(() => { const v = (globalThis as any).session.views.get('slow'); return v.errors.length as number; });
  await warnings(board);
  let end = Infinity;
  for (const limit = Date.now() + 25_000; Date.now() < end; await sleep(100)) {
    if (Date.now() > limit) throw new Error('The app never stopped waiting');
    said.add(JSON.stringify(await warnings(board, false)));
    if (end === Infinity && (await slow())) end = Date.now() + 2_500;
  }
  return [...said].map((x) => JSON.parse(x));
}

test.each(['axios', 'short', 'signal', 'own'])('a page that says so when its data takes too long gets no warning: %s', async (how) => {
  const board = await openBoard(b, `${server.origin}/orders?${how}`);
  expect(await resultsAfterTheLimit(board)).toEqual([{}]);
  expect(await text(board.view('slow'))).toContain('Your orders did not load.');
  expect(await board.page.locator('#status').innerText()).toContain('Nothing stood out.');
});

test('a page that still shows that it is loading after its time limit did not crash', async () => {
  const board = await openBoard(b, `${server.origin}/orders?axios,late`);
  expect(await resultsAfterTheLimit(board)).toEqual([{}]);
  expect(await text(board.view('slow'))).toContain('Loading orders');
});

test('a failed page that looks as if it is loading is still found after the time limit', async () => {
  const board = await openBoard(b, `${server.origin}/orders?axios,broken`);
  expect(await resultsAfterTheLimit(board)).toEqual([{ error: ['Looks the same as Slow'] }]);
  expect(await text(board.view('slow'))).toContain('Your orders did not load.');
});

test('a page that asks again at once, as after a live code update, is still waiting', async () => {
  const board = await openBoard(b, `${server.origin}/orders?own`);
  await warnings(board);
  await board.view('slow').evaluate(() => (window as any).startAgain());
  await sleep(500);
  expect(await board.page.evaluate(() => (globalThis as any).session.views.get('slow').waited)).toBe(null);
});
