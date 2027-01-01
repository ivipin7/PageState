// The first screen: nothing is read from the page before the user agreed, and the question comes only once.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { openApp, openBoard, sleep, startBrowser, type Board, type Browser } from './harness.ts';

let b: Browser, server: TestServer, url: string;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser({ hasAgreed: false }), startServer()]); url = `${server.origin}/storage`; });
afterAll(async () => { await b?.close(); await server?.close(); });
const inExtension = async <T, A>(work: (a: A) => T, a: A) => { const p = await b.ctx.newPage(); await p.goto(`chrome-extension://${b.id}/board.html`); const answer = await p.evaluate(work as any, a); await p.close(); return answer as Awaited<T>; };
beforeEach(async () => { await b.closeTabs(); await inExtension(() => chrome.storage.local.clear(), null); });
const asks = (board: Board) => board.page.locator('#agree').isVisible();

test('nothing is read, loaded or kept before the user agrees', async () => {
  const user = await openApp(b, url);
  await user.evaluate(() => (window as any).app.signIn());
  server.pages.length = server.reads.length = server.writes.length = 0;
  const board = await openBoard(b, url, null);
  await board.page.evaluate(() => {});
  expect(await asks(board)).toBe(true);
  expect(await board.page.evaluate(() => new Set([...document.querySelectorAll('.welcome > *')].map((e) => e.getBoundingClientRect().left)).size), 'one column, also in a wide window').toBe(1);
  await sleep(1500); // a board that starts anyway has loaded Original by now
  expect(await board.page.evaluate(() => ({ frames: document.querySelectorAll('iframe').length, session: 'session' in globalThis }))).toEqual({ frames: 0, session: false });
  expect([...server.pages, ...server.reads, ...server.writes]).toEqual([]);
  expect(await inExtension(async () => ({ rules: (await chrome.declarativeNetRequest.getSessionRules()).length, scripts: (await chrome.scripting.getRegisteredContentScripts()).length, kept: await chrome.storage.local.get() }), null)).toEqual({ rules: 0, scripts: 0, kept: {} });
  expect((await user.evaluate(() => indexedDB.databases())).map((d) => d.name)).toEqual(['app']);
});

test('agreeing opens the board, and the question does not come back', async () => {
  const user = await openApp(b, url);
  await user.evaluate(() => (window as any).app.signIn());
  const board = await openBoard(b, url, null);
  await board.page.click('#agree');
  await board.page.waitForFunction(() => 'session' in globalThis);
  await board.until('done');
  expect(await asks(board)).toBe(false);
  expect(await board.view('empty').evaluate(() => (window as any).app.read())).toMatchObject({ local: 'real', cookie: 'real' });
  await board.page.reload();
  await board.page.waitForFunction(() => 'session' in globalThis);
  await board.until('done');
  await board.page.close();
  const second = await openBoard(b, url);
  expect(await asks(second)).toBe(false);
});

test('closing the tab or loading it again is not a yes, and neither is the Enter key', async () => {
  await openApp(b, url);
  const board = await openBoard(b, url, null);
  await board.page.keyboard.press('Enter');
  await board.page.reload();
  await board.page.locator('#agree').waitFor();
  await board.page.close();
  expect(await asks(await openBoard(b, url, null))).toBe(true);
});

test('a yes to an older question does not count, so new reading has to be asked again', async () => {
  await inExtension(() => chrome.storage.local.set({ agreedTo: 0, introShown: true }), null);
  await openApp(b, url);
  expect(await asks(await openBoard(b, url, null))).toBe(true);
});
