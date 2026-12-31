// Pages that are made well must not get a warning, or nobody would trust the real ones.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { WARNING_APPS } from '../apps/warnings.ts';
import { forgetChoices, openBoard, says, sleep, startBrowser, text, warnings, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer(WARNING_APPS)]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => forgetChoices(b));
const open = (path: string) => openBoard(b, server.origin + path);
const NOTHING = 'Nothing stood out. Look through the views yourself: only you know if they are right.';

test('an app that tries again gets the time it needs', async () => {
  const board = await open('/patient'), { page } = board;
  // React Query is still trying, and the page still looks like Slow. That is not a problem yet.
  await says(page, 'Server error is still trying…');
  expect(await page.locator('#card-error .note').innerText()).toBe('Still trying…');
  expect(await warnings(board, false)).toEqual({});
  expect(await warnings(board)).toEqual({});
  expect(await text(board.view('error'))).toContain('Your orders did not load.');
  await expect.poll(() => page.locator('#status').innerText()).toBe(NOTHING);
});

test('a page with a clock, many numbers and clear words', async () => {
  const board = await open('/careful'), { page } = board;
  expect(await warnings(board)).toEqual({});
  await expect.poll(() => page.locator('#status').innerText()).toBe(NOTHING);
  // The page sends a report by itself. It is blocked, but not worth a line under every view.
  await expect.poll(() => board.blocked('long'), { timeout: 15_000 }).toEqual(['POST /save/report']);
  await sleep(300);
  expect(await page.locator('.note').count()).toBe(0);
});

test.each(['/fetch', '/gql'])('the sample page %s', async (path) => {
  const board = await open(path);
  expect(await warnings(board)).toEqual({});
});

test.each([['/chooser', 'slow', 'empty'], ['/chooser?empty', 'empty', 'slow']] as const)("Google's language chooser says nothing about a view: %s", async (path, has, hasNot) => {
  const board = await open(path);
  expect(await warnings(board)).toEqual({});
  for (const state of ['error', has] as const) expect(await text(board.view(state)), state).toContain('Powered by Translate');
  for (const state of ['original', hasNot] as const) expect(await text(board.view(state)), state).not.toContain('Powered by');
  const { lines, drawn } = await board.page.evaluate(() => (globalThis as any).session.views.get('error').seen);
  expect({ lines, drawn }).toEqual({ lines: ['Shop menu', 'Orders', 'Your orders did not load. Try again later.'], drawn: 0 });
});
