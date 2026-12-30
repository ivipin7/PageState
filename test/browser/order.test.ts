import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { openBoard, sleep, startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = 0; });

test('no simulated view exists, and Original cannot be clicked, before saving is blocked', async () => {
  const url = `${server.origin}/fetch`;
  await b.ctx.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    const log: string[] = ((globalThis as any).order = []);
    const update = chrome.declarativeNetRequest.updateSessionRules.bind(chrome.declarativeNetRequest);
    chrome.declarativeNetRequest.updateSessionRules = (async (o: any) => { await update(o); if (o.addRules?.some((r: any) => r.condition.requestMethods)) log.push('SAVE RULE ON'); if (o.removeRuleIds?.length) log.push('rules off, views left: ' + document.querySelectorAll('iframe').length); }) as any;
    new MutationObserver((l) => { for (const m of l) { m.addedNodes.forEach((n) => { if (n instanceof Element) { const f = n.matches('iframe') ? (n as HTMLIFrameElement) : n.querySelector('iframe'); if (f) log.push('view ' + f.name.split(':')[1], f.inert ? 'locked' : 'clickable'); } }); if (m.type === 'attributes' && (m.target as Element).tagName === 'IFRAME') log.push((m.target as HTMLElement).inert ? 'locked' : 'clickable'); } }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['inert'] });
  });
  const board = await openBoard(b, url, null);
  // Original is opened at once, long before its saving is blocked.
  await board.page.click('#open-original'); await board.page.getByText('One moment. Saving is not blocked yet.').waitFor();
  await board.until('done');
  const check = (order: string[]) => {
    const on = order.lastIndexOf('SAVE RULE ON');
    expect(on).toBeGreaterThan(0);
    expect(order.lastIndexOf('view original')).toBeLessThan(on);
    expect(order.indexOf('locked')).toBeLessThan(on);
    expect(order.indexOf('clickable')).toBeGreaterThan(on);
    for (const s of ['empty', 'slow', 'error', 'long', 'missing']) expect(order.indexOf(`view ${s}`)).toBeGreaterThan(on);
  };
  const order = () => board.page.evaluate(() => (globalThis as any).order as string[]);
  check(await order());
  // Reload all: every view goes before the rule does.
  await board.page.keyboard.press('Escape'); await board.page.locator('#back').waitFor({ state: 'detached' });
  await board.page.evaluate(() => { (globalThis as any).order.length = 0; });
  await board.page.click('#reload'); await board.page.click('#open-original'); await sleep(200); await board.until('done');
  expect((await order())[0]).toBe('rules off, views left: 0');
  check(await order());
  // A reloaded board tab protects itself again.
  await board.page.reload(); await board.page.click('#open-original'); await board.until('done'); check(await order());
  await sleep(500);
  server.writes.length = 0;
  await board.view('empty').evaluate(() => (window as any).saveAll());
  expect(server.writes).toEqual([]);
  await board.page.close();
});

test('if a rule cannot be turned on, no simulated view is made', async () => {
  await b.ctx.addInitScript(() => { if (location.protocol === 'chrome-extension:') { const update = chrome.declarativeNetRequest.updateSessionRules.bind(chrome.declarativeNetRequest); if (location.search.includes('breakrules')) chrome.declarativeNetRequest.updateSessionRules = (async (o: any) => { if (!o.addRules?.some((r: any) => r.condition.requestMethods)) await update(o); }) as any; } });
  const page = await b.ctx.newPage();
  await page.goto(`chrome-extension://${b.id}/board.html?${new URLSearchParams({ url: `${server.origin}/fetch`, breakrules: '1' })}`);
  await page.waitForFunction(() => (globalThis as any).session.phase === 'stopped', null, { timeout: 20_000 });
  expect(await page.locator('#status').innerText()).toBe('Saving could not be blocked, so PageStates stopped.');
  expect(await page.locator('iframe').count()).toBe(0);
  await page.close();
});

