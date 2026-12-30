import { expect } from 'vitest';
import { STATES } from '../../src/core/states.ts';
import type { TestServer } from '../apps/server.ts';
import { openApp, openBoard, sleep, type Browser } from './harness.ts';

export const SAVE_COUNT = 17;

/** Tries every save and logout in every view, with the page script and the browser rules on. */
export async function tryEverythingInTheViews(b: Browser, server: TestServer, path: string) {
  const url = server.origin + path;
  const user = await openApp(b, url);
  if (path === '/serviceworker') await user.evaluate(() => (window as any).installed);
  const board = await openBoard(b, url);
  // What the page itself sends while Original loads is allowed. Nothing after that is.
  expect(server.writes.filter((w) => w !== 'POST /api/seen')).toEqual([]);
  server.writes.length = 0;
  expect(await Promise.all(STATES.map((s) => board.view(s).evaluate(() => (window as any).saveAll())))).toEqual(STATES.map(() => SAVE_COUNT));
  for (const name of ['form', 'formSubmit', 'logoutLink', 'logoutScript']) await Promise.all(STATES.map((s) => board.view(s).evaluate((n) => { setTimeout((window as any).leaving[n]); }, name)));
  await sleep(600);
  expect(server.writes).toEqual([]);
  for (const s of STATES) expect(await board.blocked(s)).toEqual(expect.arrayContaining(['POST /save/fetch', 'POST /save/form', 'GET /logout']));
  // The user's own tab still saves. Only an app with a worker is the exception, and the board says so.
  await user.evaluate(() => (window as any).saves.fetch().catch(() => {}));
  expect(server.writes).toEqual(path === '/serviceworker' ? [] : ['POST /save/fetch']);
  expect(await board.page.locator('#note').innerText()).toContain(/worker/.test(path) ? 'background worker' : '');
}

/** The same without the page script, so only the browser rules are left. */
export async function tryEverythingWithoutThePageScript(b: Browser, server: TestServer, path: string) {
  const url = server.origin + path;
  const user = await openApp(b, url);
  if (path === '/serviceworker') await user.evaluate(() => (window as any).installed);
  const board = await openBoard(b, url);
  await board.page.evaluate(async (u) => {
    await chrome.scripting.unregisterContentScripts();
    const f = document.createElement('iframe'); f.id = 'bare'; f.src = u; document.body.append(f); await new Promise((ok) => (f.onload = ok));
  }, url);
  const bare = (await (await board.page.waitForSelector('#bare')).contentFrame())!;
  server.writes.length = 0;
  // Only the page script knows that an app has just started its first shared worker, so that one save is left out here.
  const arrived = () => server.writes.filter((w) => /worker/.test(path) || !w.includes('sharedworker'));
  expect(await bare.evaluate(() => (window as any).saveAll())).toBe(SAVE_COUNT);
  await sleep(500);
  expect(arrived()).toEqual([]);
  for (const name of ['form', 'logoutScript']) { await bare.evaluate((n) => { setTimeout((window as any).leaving[n]); }, name).catch(() => {}); await sleep(300); }
  expect(arrived()).toEqual([]);
}
