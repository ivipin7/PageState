// What the board says when something is not as expected.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import type { Page } from 'playwright-core';
import { startServer, type TestServer } from '../apps/server.ts';
import { clickIn, forgetChoices, openApp, openBoard, ready, says, sleep, startBrowser, text, warnings, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(async () => { server.writes.length = server.reads.length = 0; await forgetChoices(b); });
const open = (path: string) => openBoard(b, server.origin + path);

test('it says so when there is nothing to change', async () => {
  let board = await open('/static');
  await says(board.page, "This page got its data before it reached the browser, or it has none. PageStates can't change that data yet.");
  expect(await board.page.locator('.card.dimmed').count()).toBe(5);
  expect(await board.page.locator('#finish').count()).toBe(0); // no request waits, so there is nothing to finish
  await board.page.close();
  board = await open('/shop');
  await says(board.page, 'This page has no lists, so Empty changes nothing here.');
  expect(await board.page.locator('.card.dimmed').count()).toBe(1);
  expect(await text(board.view('long'))).toContain('Tea shop Tea shop Tea shop');
});

test('new tabs and other websites', async () => {
  const board = await open('/links'), { page } = board;
  const tabs = b.ctx.pages().length;
  await page.click('#open-long'); await clickIn(board, 'long', '#tab');
  await says(page, 'Not opened. A new tab would be your real app.');
  expect(b.ctx.pages()).toHaveLength(tabs);
  await clickIn(board, 'long', '#away');
  await says(page, 'This view left your app.');
  await page.getByRole('button', { name: 'Reload view' }).click();
  await board.until('done');
  expect(await text(board.view('long'))).toContain('Blue ceramic mug Blue ceramic mug');
  // Also when it leaves right after it loaded again, in the same second.
  await board.view('long').evaluate(() => { document.title = 'old'; setTimeout(() => location.reload()); });
  await ready(board.view('long'));
  await board.view('long').evaluate(() => { setTimeout(() => document.querySelector<HTMLElement>('#away')!.click()); });
  await says(page, 'This view left your app.');
});

test('an app that is not running, and pages that cannot be shown', async () => {
  const other = await startServer(), url = `${other.origin}/fetch`; await other.close();
  const board = await openBoard(b, url, null), { page } = board;
  await says(page, `${new URL(url).host} did not answer. Is your app running?`);
  expect(await page.locator('iframe').count()).toBe(0);
  await page.getByRole('button', { name: 'Try again' }).click(); await sleep(200);
  await says(page, 'did not answer');
  for (const [address, words] of [['edge://settings', 'Open your app first, then click PageStates.'], ['https://example.com/', 'PageStates works on localhost for now.'], ['', 'Open your app first, then click PageStates.']]) {
    await page.goto(`chrome-extension://${b.id}/board.html?${new URLSearchParams({ url: address })}`);
    expect(await page.locator('#status').innerText()).toBe(words);
  }
});

test('after a freeze, a new board finds the view that froze and leaves it out', async () => {
  const url = `${server.origin}/loop`; const user = await openApp(b, url);
  const board = await openBoard(b, url, null);
  await says(board.page, 'A view froze, and that stopped all the views.');
  const reopen = async (page: Page, name: string) => { const next = b.ctx.waitForEvent('page'); await page.getByRole('button', { name }).click(); const p = await next; await p.waitForLoadState(); return p; };
  let page = await reopen(board.page, 'Reopen board');
  await page.getByText('Missing data froze, and that stopped all the views.').waitFor({ timeout: 40_000 });
  page = await reopen(page, 'Reopen without Missing data');
  await page.waitForFunction(() => (globalThis as any).session?.phase === 'done', null, { timeout: 40_000 });
  expect(await page.locator('#card-missing').innerText()).toContain('Left out, because it froze the board.');
  expect(await page.locator('iframe').count()).toBe(5);
  expect(await text(page.frames().find((f) => f.name().startsWith('pagestates:long:'))!)).toContain('Blue ceramic mug Blue ceramic mug');
  expect(await user.evaluate(() => 1 + 1)).toBe(2); // the user's own tab never stopped
}, 110_000);

test('a page that needs more than ten seconds the first time', async () => {
  const board = await openBoard(b, `${server.origin}/late`, null);
  await says(board.page, 'Your app needs a while to answer. Still waiting…');
  await board.until('done');
  expect(await text(board.view('original'))).toContain('Walnut desk lamp from Salem');
  expect(await text(board.view('empty'))).toContain('No orders yet');
});

test('no result is shown while a view is still loading', async () => {
  // Every view needs more time here than the board waits before it starts the next one.
  const board = await open('/heavy'), { page } = board;
  await says(page, 'Loading the other views: ');
  expect(await page.getByText('Nothing stood out').count()).toBe(0);
  expect((await warnings(board)).missing).toEqual(["Crashed: Cannot read properties of null (reading 'toUpperCase')"]);
  expect(await page.getByText('Loading the other views: ').count()).toBe(0);
  await says(page, 'things to look at');
});
