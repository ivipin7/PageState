// The screen itself: what it says, and how to move around in it.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { clickIn, forgetChoices, openBoard, says, sleep, startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(async () => { server.writes.length = server.reads.length = 0; await forgetChoices(b); });
const open = (path: string) => openBoard(b, server.origin + path);

test('each view says what it simulates, and the page is loaded once for each', async () => {
  const board = await open('/fetch');
  expect(await board.page.locator('main .card > header h2').allInnerTexts()).toEqual(['Original', 'Empty', 'Slow', 'Server error', 'Long text', 'Missing data']);
  expect(await board.page.locator('main .card > header p').allInnerTexts()).toEqual(['Your page as it is now', 'Every list is empty', 'The data has not arrived', 'Every data request fails', 'Every text is much longer', 'Every second row lost its text']);
  expect(await board.page.locator('.base').innerText()).toContain('Saving is blocked on this board. Your data stays on this computer.');
  expect(await board.page.title()).toBe(`PageStates: ${new URL(server.origin).host}/fetch`);
  // Chrome makes text on extension pages smaller, unless the page says otherwise.
  expect(await board.page.evaluate(() => Math.min(...[...document.querySelectorAll('button, p, h1, h2')].filter((x) => x.textContent).map((x) => parseFloat(getComputedStyle(x).fontSize))))).toBeGreaterThanOrEqual(13);
  // Opening and closing a view at full size must not load it again.
  const loads = server.pages.filter((p) => p === '/fetch').length;
  await board.page.click('#open-long'); await board.page.click('#back'); await board.page.click('#open-empty'); await board.page.keyboard.press('Escape');
  await sleep(300);
  expect(server.pages.filter((p) => p === '/fetch')).toHaveLength(loads);
});

test('a small view opens at full size, can be used there, and still saves nothing', async () => {
  const board = await open('/links'), { page } = board;
  for (const state of ['original', 'long'] as const) {
    await page.click(`#open-${state}`);
    expect(await page.evaluate((s) => { const f = [...document.querySelectorAll('iframe')].find((x) => x.name.startsWith(`pagestates:${s}:`))!; return Math.round(f.getBoundingClientRect().width); }, state)).toBe(1280);
    await clickIn(board, state, '#save');
    await says(page, 'Not sent from this view: POST /save/click');
    expect(await page.locator('.about > p').first().innerText()).toMatch(/\. Not sent: POST \/save\/click – It may change data$/);
    await page.click('#back');
    expect(await page.locator(`#card-${state} .note`).innerText()).toBe('Not sent: POST /save/click');
  }
  expect(server.writes).toEqual([]);
  // At the small size, a click opens the view and never reaches the page.
  // The browser needs a moment to notice what is under the mouse now. A person is never this fast.
  await sleep(300); await clickIn(board, 'missing', '#save', { isOpen: false }); await sleep(300);
  expect(await page.locator('#tab-missing').getAttribute('aria-selected')).toBe('true');
  expect(await board.blocked('missing')).toEqual([]);
});

test('everything works from the keyboard', async () => {
  const board = await open('/links'), { page } = board;
  const focus = (id: string) => expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe(id);
  await page.focus('#open-original'); await page.keyboard.press('Enter');
  await focus('tab-original');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await focus('tab-slow');
  await page.keyboard.press('End'); await focus('tab-missing');
  await page.keyboard.press('ArrowRight'); await focus('tab-original');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Escape');
  await focus('open-missing');
  // Only the board's own buttons can be reached: never the inside of a small view.
  await page.focus('body'); const reached = new Set<string>();
  for (let i = 0; i < 16; i++) { await page.keyboard.press('Tab'); reached.add(await page.evaluate(() => document.activeElement!.tagName)); }
  expect(reached).not.toContain('IFRAME');
  // Esc also works from inside the page, unless the page needs it for itself.
  await page.click('#open-empty'); await clickIn(board, 'empty', 'h1');
  expect(await board.view('empty').evaluate(() => document.hasFocus())).toBe(true);
  await board.view('empty').evaluate(() => document.querySelector('dialog')!.showModal());
  await page.keyboard.press('Escape'); await sleep(300); expect(await page.locator('#back').count()).toBe(1);
  await page.keyboard.press('Escape'); await page.locator('#back').waitFor({ state: 'detached' });
});

test('small windows, 200% zoom and long lists stay usable', async () => {
  const board = await open('/fetch'), { page } = board;
  for (const [width, height] of [[1500, 1000], [1366, 640], [750, 500], [360, 640]]) {
    await page.setViewportSize({ width, height }); await sleep(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} wide`).toBeLessThanOrEqual(0);
  }
  // On a normal laptop screen all six views are visible without scrolling.
  await page.setViewportSize({ width: 1366, height: 640 }); await sleep(150);
  expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.box')].map((x) => x.getBoundingClientRect().bottom)) <= innerHeight)).toBe(true);
});
