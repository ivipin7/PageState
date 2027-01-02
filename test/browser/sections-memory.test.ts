// What PageStates remembers in the user's own tab: names of buttons, only after they agreed, and nothing they typed.
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import type { Page } from 'playwright-core';
import { startSections, type SectionServer } from '../apps/sections.ts';
import { openApp, openBoard, sleep, startBrowser, type Browser } from './harness.ts';
import { click, clickAt, heads, SETTINGS } from './sections.ts';

let b: Browser, server: SectionServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser({ hasAgreed: false }), startSections()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
/** What the extension knows about the tab at this address. */
async function known(app: Page): Promise<any> {
  const p = await b.ctx.newPage(); await p.goto(`chrome-extension://${b.id}/board.html`);
  const answer = await p.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url)!; return (await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: () => (globalThis as any).pagestatesTab?.() ?? null }))[0].result; }, app.url());
  await p.close(); return answer;
}

// This one comes first: nobody has agreed yet.
test('nothing is remembered before the yes. Then the first board says that the tab is elsewhere, and the views can follow', async () => {
  const app = await openApp(b, `${server.origin}/`);
  await click(app, 'Settings'); await sleep(300);
  expect(await known(app)).toBe(null);
  const board = await openBoard(b, app.url(), null);
  await board.page.click('#agree'); await board.page.waitForFunction(() => 'session' in globalThis); await board.until('done');
  expect(await heads(board)).toEqual(['Orders']);
  expect(await board.page.locator('#elsewhere').innerText()).toContain('Bring the other views here');
  await clickAt(board, 'empty', SETTINGS, false);
  await board.page.locator('.bring').click(); await sleep(200); await board.until('done');
  expect(await heads(board)).toEqual(['Settings']);
  await board.page.evaluate(() => (globalThis as any).session.show(null));
  expect(await board.page.locator('#elsewhere').count()).toBe(0);
  // From now on, clicks in this tab are remembered, without loading it again.
  await click(app, 'Messages');
  expect((await known(app)).steps.map((s: any) => s.name)).toEqual([expect.stringMatching(/^Messages/)]);
});

test('only names of buttons, never what somebody typed or switched, and the page cannot see it', async () => {
  const app = await openApp(b, `${server.origin}/`);
  await app.locator('#search').click(); await app.keyboard.type('my secret words'); await app.locator('#dark').click(); await app.locator('label').click({ position: { x: 30, y: 5 } });
  await click(app, 'Settings'); await sleep(300);
  const { steps, address } = await known(app);
  expect(steps).toEqual([{ kind: 'button', name: 'Settings', id: '', path: 'button nav body html', nth: 0, of: 1 }]);
  expect(JSON.stringify([steps, address])).not.toContain('secret');
  expect(await app.evaluate(() => Object.keys(window).filter((k) => /pagestates/i.test(k)))).toEqual([]);
  // A page that loads again starts from nothing.
  await app.reload(); await app.waitForFunction(() => document.title === 'ready');
  expect((await known(app)).steps).toEqual([]);
});

test('at most twelve clicks, and none from before the address changed', async () => {
  const app = await openApp(b, `${server.origin}/`);
  for (let i = 0; i < 8; i++) { await click(app, 'Settings'); await click(app, 'Dashboard'); }
  expect((await known(app)).steps).toHaveLength(12);
  await app.evaluate(() => history.pushState({}, '', '/help')); await sleep(100);
  expect(await known(app)).toMatchObject({ address: `${server.origin}/help`, steps: [] });
  await click(app, 'Settings'); await app.evaluate(() => history.replaceState({ scroll: 5 }, '')); await sleep(100);
  expect((await known(app)).steps).toHaveLength(1);
});
