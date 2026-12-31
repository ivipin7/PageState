// Problems that the board has to point out, each on a page that really has it.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { WARNING_APPS } from '../apps/warnings.ts';
import { clickIn, forgetChoices, openBoard, says, startBrowser, text, warnings, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer(WARNING_APPS)]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => forgetChoices(b));
const open = (path: string) => openBoard(b, server.origin + path);

test('a crash is named, on the small view and at full size, and goes away when the page is repaired', async () => {
  const board = await open('/crash'), { page } = board;
  expect(await warnings(board)).toEqual({ missing: ["Crashed: Cannot read properties of null (reading 'toUpperCase')"], error: ['Looks the same as Empty'] });
  expect(await page.locator('#status').innerText()).toBe('2 things to look at');
  expect(await page.locator('#card-missing .warning').innerText()).toContain('Crashed: Cannot read properties of null');
  // The words and the button next to them never cover each other.
  for (const width of [1500, 1000, 360]) {
    await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(150);
    expect(await page.evaluate(() => { const [a, b] = ['#fields-anchor > button', '#card-missing .warning'].map((s) => document.querySelector(s)!.getBoundingClientRect()); return a.right <= b.left && b.width > 100; }), `${width} wide`).toBe(true);
  }
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.click('#open-missing');
  await says(page, 'Most of the page is gone.');
  expect(await page.locator('.tabs .dot').count()).toBe(2);
  // The board follows the page: this is what a live code update does.
  await board.view('missing').evaluate(() => { document.querySelector('#root')!.innerHTML = '<h1>Orders</h1><ul><li>Blue ceramic mug from ERODE</li><li>no title from NO CITY</li><li>Linen notebook from KARUR</li></ul>'; });
  await page.locator('.warnings').waitFor({ state: 'detached', timeout: 4_000 });
  await page.click('#back');
  expect(await page.locator('#status').innerText()).toBe('1 thing to look at');
});

test('an error screen inside a page with a big menu', async () => {
  const board = await open('/boundary');
  expect(await warnings(board)).toMatchObject({ missing: ["An error screen replaced part of the page: Cannot read properties of null (reading 'toUpperCase')"] });
});

test('a spinner that never stops, text that is too wide, and the word null', async () => {
  const board = await open('/careless'), found = await warnings(board);
  expect(found).toEqual({ error: ['Still shows a loading animation, like Slow'], long: [expect.stringMatching(/^Wider than the screen by \d+ pixels$/)], missing: ['Shows the word “null”'] });
});

test('a page that is sent away, but not one where the user walked away', async () => {
  const board = await open('/strict'), { page } = board;
  expect(await warnings(board)).toEqual({ error: ['Sent to another page: /login'] });
  await page.click('#open-original'); await clickIn(board, 'original', '#first');
  await board.view('original').waitForFunction(() => location.pathname === '/orders/1');
  await page.click('#tab-long'); await clickIn(board, 'long', '#first');
  await board.view('long').waitForFunction(() => location.pathname === '/orders/1');
  await page.waitForTimeout(1_500);
  expect(await warnings(board)).toEqual({ error: ['Sent to another page: /login'] });
});

test('reports that a page sends by itself do not hide what is wrong', async () => {
  const board = await open('/reports');
  expect(await warnings(board)).toEqual({ missing: ["Crashed: Cannot read properties of null (reading 'toUpperCase')"], error: ['Looks the same as Empty'] });
  expect(await board.page.getByText('This view asked for something new').count()).toBe(0);
});

test('a view that got no real answer is not judged, but Server error still is', async () => {
  const board = await open('/different');
  expect(await warnings(board)).toEqual({ error: ['Looks the same as Slow'] });
  await says(board.page, 'This view asked for something new, so part of it may look wrong.');
});

test('a good page whose numbers come from a POST that is different every time gets no warning', async () => {
  server.reads.length = 0;
  const board = await open('/numbers');
  expect(await warnings(board)).toEqual({});
  expect(await board.page.getByText('This view asked for something new').count()).toBe(0);
  for (const state of ['empty', 'long', 'missing'] as const) expect(await text(board.view(state)), state).toContain('4 open, 0 late');
  expect(server.reads.filter((r) => r === 'numbers')).toHaveLength(1); // only Original asked the server
});

test('a view that loads itself again and again does not hold up the result', async () => {
  const board = await open('/again');
  expect(await board.page.locator('#status').innerText()).toMatch(/^Loading the other views: \d of 5$/);
  expect(await warnings(board)).toEqual({});
  // The board looks at the time once a second, so its words follow a moment later.
  await expect.poll(() => board.page.locator('#status').innerText(), { timeout: 3_000 }).toBe('Not every view could be checked. Look through the views yourself.');
  await says(board.page, 'This view keeps loading, so it could not be checked.');
});
