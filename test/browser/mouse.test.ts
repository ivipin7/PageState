// The mouse always belongs to what is on the screen: to the page at full size, and never to a small view.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { STATES } from '../../src/core/states.ts';
import { startServer, type TestServer } from '../apps/server.ts';
import { forgetChoices, openBoard, sleep, startBrowser, type Board, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => forgetChoices(b));

test('while a view changes its size, every picture says again where the pages are', async () => {
  // Without this, a picture drawn at the wrong moment sends every click to a view that is closed.
  const { page } = await openBoard(b, server.origin + '/links');
  for (const state of ['long', null] as const) {
    await sleep(700);
    const places = await page.evaluate((s) => new Promise<string[]>((ok) => {
      const frame = [...document.querySelectorAll('iframe')].find((f) => f.name.startsWith('pagestates:long:'))!, all: string[] = [];
      const next = () => { all.push(getComputedStyle(frame).transform); if (all.length < 16) requestAnimationFrame(next); else ok(all.slice(4)); };
      (globalThis as any).session.show(s); requestAnimationFrame(next);
    }), state);
    expect(places.filter((p, i) => p === places[i - 1])).toEqual([]);
  }
  await sleep(700); // and then it rests, exactly in its place
  expect(await page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => new DOMMatrix(getComputedStyle(f).transform).e))).toEqual([0, 0, 0, 0, 0, 0]);
});

/** Moves the mouse over the middle of every view and over the bar at the top, and finds out which pages notice. */
async function wrongPlaces({ page, view }: Board): Promise<string[]> {
  await Promise.all(STATES.map((s) => view(s).evaluate(() => { const w = window as any; if (w.moves === undefined) addEventListener('pointermove', () => { w.moves++; }, true); w.moves = 0; })));
  const places = await page.evaluate(() => [...document.querySelectorAll('.box, .top')].map((x) => { const r = x.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }).filter((p) => p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight));
  const wrong: string[] = [];
  for (const { x, y } of places) {
    const onScreen = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e instanceof HTMLIFrameElement ? e.name.split(':')[1] : 'the board'; }, [x, y]);
    await page.mouse.move(x - 1, y); await page.mouse.move(x, y); await sleep(40);
    const heard = (await Promise.all(STATES.map(async (s) => ((await view(s).evaluate(() => { const n = (window as any).moves; (window as any).moves = 0; return n; })) ? s : '')))).filter(Boolean).join() || 'the board';
    if (heard !== onScreen) wrong.push(`${onScreen} is at ${x},${y}, but ${heard} got the mouse`);
  }
  return wrong;
}

// Nobody thinks of every order in which people do things, so this picks one. PS_SEED tries another.
test('the mouse reaches what is on the screen, whatever happened before', async () => {
  let seed = Number(process.env.PS_SEED ?? 1);
  const upTo = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); }, pick = <T>(all: readonly T[]) => all[upTo(all.length)];
  for (let round = 0; round < 2; round++) {
    const board = await openBoard(b, server.origin + '/links'), { page } = board, done: string[] = [];
    const keys = async (all: string[]) => { for (const k of all) await page.keyboard.press(k); };
    // Fast keys on a new board: this is where it went wrong.
    await page.focus('#open-original'); await keys(['Enter', 'ArrowRight', 'ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Escape', ...Array(16).fill('Tab')]);
    for (let i = 0; i < 9; i++) {
      expect(await wrongPlaces(board), `after ${done.join(', ') || 'the first keys'}`).toEqual([]);
      const open = await page.evaluate(() => (globalThis as any).session.open), what = pick(['click', 'click', 'keys', 'size']);
      if (what === 'click') { const to = open ? pick(['#back', ...STATES.map((s) => `#tab-${s}`)]) : `#open-${pick(STATES)}`; done.push(to); await page.click(to); expect(await page.evaluate(() => (globalThis as any).session.open), `after ${done.join(', ')}`).toBe(to === '#back' ? null : to.split('-')[1]); }
      else if (what === 'keys') { const some = Array.from({ length: 2 + upTo(8) }, () => pick(['Tab', 'Tab', 'Shift+Tab', 'ArrowRight', 'ArrowLeft', 'End', 'Escape'])); done.push(...some); await keys(some); }
      else { const size = pick([{ width: 1500, height: 1000 }, { width: 1366, height: 640 }, { width: 750, height: 900 }]); done.push(`${size.width} wide`); await page.setViewportSize(size); await sleep(100); }
    }
    await page.close();
  }
  expect(server.writes).toEqual([]);
});
