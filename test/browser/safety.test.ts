import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { forgetChoices, openApp, openBoard, says, sleep, startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = 0; });
/** The script that remembers clicks in the user's own tabs stays, so it does not count. */
const rulesNow = async () => { const p = await b.ctx.newPage(); await p.goto(`chrome-extension://${b.id}/board.html`); const n = await p.evaluate(async () => ({ rules: (await chrome.declarativeNetRequest.getSessionRules()).length, scripts: (await chrome.scripting.getRegisteredContentScripts()).filter((s) => s.id !== 'trail').length })); await p.close(); return n; };

test('the real login, storage, databases and cookies survive signing out in every view', async () => {
  const url = `${server.origin}/storage`;
  const user = await openApp(b, url);
  await user.evaluate(() => (window as any).app.signIn());
  const signedIn = { local: 'real', cookie: 'real', database: 'real', tab: true };
  const read = (f: any) => f.evaluate(() => (window as any).app.read());
  const board = await openBoard(b, url);
  for (const state of ['original', 'empty', 'slow', 'error', 'long', 'missing'] as const) {
    expect(await read(board.view(state)), `${state} starts signed in`).toEqual(signedIn);
    await board.view(state).evaluate(() => (window as any).app.signOut());
    expect(await read(board.view(state)), `${state} is signed out there`).toEqual({ local: null, cookie: null, database: null, tab: false });
    expect(await read(user), `the real tab after ${state}`).toEqual(signedIn);
  }
  expect(await user.evaluate(() => (window as any).app.cached())).toBe('real');
  expect(await user.evaluate(() => (window as any).app.heard())).toEqual([]);
  // Original renewed the tab-only login while loading. The real tab must still be able to renew it.
  await user.evaluate(() => (window as any).app.renew());
  expect(await read(user)).toEqual(signedIn);
  await board.page.close(); await sleep(800);
  expect((await user.evaluate(() => indexedDB.databases())).map((d) => d.name)).toEqual(['app']);
  await user.close();
});

test('no login appears in a frame name, an address or a message', async () => {
  const url = `${server.origin}/storage`;
  const user = await openApp(b, url);
  await user.evaluate(async () => { sessionStorage.setItem('tabLogin2', 'SECRET-IN-TAB'); document.cookie = 'c=SECRET-COOKIE'; });
  await b.ctx.addInitScript(() => { if (location.protocol === 'chrome-extension:') { const seen: string[] = ((globalThis as any).seen = []); addEventListener('message', (e) => seen.push(JSON.stringify(e.data))); new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n instanceof Element) for (const f of [n, ...n.querySelectorAll('iframe')]) if (f instanceof HTMLIFrameElement) seen.push(f.name + ' ' + f.src); }))).observe(document, { subtree: true, childList: true }); } });
  const board = await openBoard(b, url);
  const seen: string[] = await board.page.evaluate(() => (globalThis as any).seen);
  expect(seen.length).toBeGreaterThan(10);
  expect(seen.join('\n')).not.toContain('SECRET');
  expect(await board.view('empty').evaluate(() => sessionStorage.getItem('tabLogin2'))).toBe('SECRET-IN-TAB');
  expect(await board.view('empty').evaluate(() => [name, Object.keys(sessionStorage).join()].join())).not.toContain('pagestates');
  await board.page.close(); await user.close();
});

test('nothing is left behind when the board closes, or its tab goes somewhere else', async () => {
  const url = `${server.origin}/fetch`; const user = await openApp(b, url);
  const board = await openBoard(b, url);
  expect((await rulesNow()).rules).toBeGreaterThanOrEqual(3);
  await board.page.close(); await sleep(600);
  expect(await rulesNow()).toEqual({ rules: 0, scripts: 0 });
  const second = await openBoard(b, url);
  await second.page.goto(url); await sleep(800);
  expect(await rulesNow()).toEqual({ rules: 0, scripts: 0 });
  server.writes.length = 0; await second.page.evaluate(() => (window as any).saves.fetch()); expect(server.writes).toHaveLength(1);
  // With the board closed the page has no trace of the extension.
  await user.reload();
  expect(await user.evaluate(() => [fetch, XMLHttpRequest.prototype.send, Storage.prototype.setItem].every((f) => /\[native code\]/.test(Function.prototype.toString.call(f))))).toBe(true);
  await second.page.close(); await user.close();
});

test('a normal tab, another website or another extension cannot switch the page script on', async () => {
  const url = `${server.origin}/fetch`; const board = await openBoard(b, url); // so the script is registered
  const isOn = (f: any) => f.evaluate(() => !/\[native code\]/.test(Function.prototype.toString.call(XMLHttpRequest.prototype.send)));
  expect(await isOn(board.view('empty'))).toBe(true);
  expect(await isOn(await openApp(b, url))).toBe(false);
  const embed = async (page: any, target: string) => { await page.evaluate((u: string) => { const f = document.createElement('iframe'); f.name = 'pagestates:empty:abcdef'; f.id = 'x'; f.src = u; document.body.append(f); return new Promise((ok) => (f.onload = ok)); }, target); return (await page.waitForSelector('#x')).contentFrame(); };
  const inner = server.origin + '/blank'; // may be framed by anyone
  const site = await b.ctx.newPage(); await site.goto(inner.replace('localhost', '127.0.0.1'));
  expect(await isOn(await embed(site, inner))).toBe(false);
  const dir = mkdtempSync(join(tmpdir(), 'pagestates-other-')); cpSync('dist/board.html', join(dir, 'other.html'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Other', version: '1' }));
  const other = await b.load(dir); expect(other).not.toBe(b.id);
  const page = await b.ctx.newPage(); await page.goto(`chrome-extension://${other}/other.html`);
  expect(await isOn(await embed(page, inner))).toBe(false);
  await page.close(); await board.page.close(); rmSync(dir, { recursive: true, force: true });
});

test('the board works under any extension ID, because each store gives its own', async () => {
  expect(JSON.parse(readFileSync('dist/manifest.json', 'utf8'))).not.toHaveProperty('key'); // a store may refuse it
  const dir = mkdtempSync(join(tmpdir(), 'pagestates-copy-')); cpSync('dist', dir, { recursive: true });
  const id = await b.load(dir); expect(id).not.toBe(b.id);
  await forgetChoices({ ctx: b.ctx, id });
  const url = `${server.origin}/fetch`, user = await openApp(b, url);
  const board = await openBoard({ ...b, id }, url);
  expect(await board.page.evaluate(() => [...(globalThis as any).session.views.keys()])).toHaveLength(6);
  await board.page.close(); await user.close(); rmSync(dir, { recursive: true, force: true });
});

test('the extension cannot make network calls of its own', async () => {
  const page = await b.ctx.newPage(); await page.goto(`chrome-extension://${b.id}/board.html`);
  server.pages.length = server.reads.length = 0;
  const tries = await page.evaluate(async (o) => { const image = new Promise((ok) => { const i = new Image(); i.onload = () => ok('sent'); i.onerror = () => ok('blocked'); i.src = `${o}/api/image`; }); return [await fetch(`${o}/api/orders`).then(() => 'sent', () => 'blocked'), await image, navigator.sendBeacon(`${o}/save/x`) && 'beacon']; }, server.origin);
  await sleep(200);
  expect(tries.slice(0, 2)).toEqual(['blocked', 'blocked']);
  expect([...server.reads, ...server.writes]).toEqual([]);
  expect(JSON.parse(readFileSync('dist/manifest.json', 'utf8')).content_security_policy.extension_pages).toContain("connect-src 'none'");
  await page.close();
});

test('a worker cannot change the real database from any view', async () => {
  const url = `${server.origin}/notes`, user = await openApp(b, url);
  expect(await user.evaluate(() => (window as any).write('real'))).toBe('written');
  const board = await openBoard(b, url);
  for (const state of ['original', 'empty', 'long'] as const) for (const way of ['write', 'writeWithNewWorker']) expect(await board.view(state).evaluate((w) => (window as any)[w]('from the board'), way), `${state} ${way}`).toBe('no answer');
  expect(await user.evaluate(() => (window as any).read())).toBe('real');
  expect(await user.evaluate(() => (window as any).write('real again'))).toBe('written'); // the user's own tab still works
  await says(board.page, 'This app uses a web worker, which is stopped here.');
  await board.page.close(); await user.close();
});

test('copies of a database are deleted later when the app was closed before the board', async () => {
  const url = `${server.origin}/notes`, copies = (p: any) => p.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name!.startsWith('pagestates-copy:')).length);
  const user = await openApp(b, url), board = await openBoard(b, url);
  expect(await copies(user)).toBeGreaterThan(0);
  await user.close(); await board.page.close(); await sleep(600);
  const again = await openApp(b, url);
  await expect.poll(() => copies(again), { timeout: 5_000 }).toBe(0);
  await again.close();
});
