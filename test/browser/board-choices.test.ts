// What can be switched on and off on the board.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { forgetChoices, openBoard, says, startBrowser, text, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(async () => { server.writes.length = server.reads.length = 0; await forgetChoices(b); });
const open = (path: string) => openBoard(b, server.origin + path);

test('requests can be switched off, and the choice is remembered', async () => {
  let board = await open('/fetch'); let { page } = board;
  const list = () => page.locator('#requests');
  await page.getByRole('button', { name: 'Choose requests (2 of 2)' }).click();
  expect(await list().locator('code').allInnerTexts()).toEqual(['GET /api/orders', 'POST /api/seen']);
  server.reads.length = 0;
  await list().getByRole('switch', { name: 'GET /api/orders' }).click();
  await board.until('simulating'); await board.until('done');
  for (const state of ['empty', 'slow', 'error', 'long', 'missing'] as const) expect(await text(board.view(state)), state).toContain('Walnut desk lamp from Salem');
  expect(server.reads).toEqual([]); // the recording is used again
  await page.close();
  board = await open('/fetch'); page = board.page;
  await page.getByRole('button', { name: 'Choose requests (1 of 2)' }).click();
  expect(await text(board.view('empty'))).toContain('Walnut desk lamp from Salem');
  await list().getByRole('switch', { name: 'GET /api/orders' }).click();
  await board.until('simulating'); await board.until('done');
  expect(await text(board.view('empty'))).toContain('No orders yet');
});

test('an emptied field can be switched off, and only Missing data loads again', async () => {
  const board = await open('/fetch'), { page } = board;
  const loads = () => server.pages.filter((p) => p === '/fetch').length, before = loads();
  await page.getByRole('button', { name: 'Emptied fields (2)' }).click();
  await page.locator('#fields').getByRole('switch', { name: 'data[].title' }).click();
  await board.until('simulating'); await board.until('done');
  expect(await text(board.view('missing'))).toContain('Walnut desk lamp from (no city) ORD-2');
  expect(loads()).toBe(before + 1);
  expect(await text(board.view('long'))).toContain('Walnut desk lamp Walnut desk lamp'); // Long text does not follow this choice
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Emptied fields (1)' }).waitFor();
});

test('the slow view can finish, and be slow again', async () => {
  const board = await open('/fetch'), { page } = board;
  await page.click('#finish');
  await board.view('slow').waitForFunction(() => document.body.innerText.includes('Walnut desk lamp'));
  await page.getByRole('button', { name: 'Make it slow again' }).click();
  await page.locator('#finish').waitFor();
  expect(await text(board.view('slow'))).toContain('Loading...');
});

test('a login that runs out while the board is open', async () => {
  const board = await open('/fetch');
  await b.ctx.route('**/api/orders*', (route) => route.fulfill({ status: 401, json: { message: 'signed out' } }));
  await board.view('original').evaluate(() => fetch('/api/orders'));
  await says(board.page, 'Your login ran out on this board. Your own tab is not affected.');
  await b.ctx.unroute('**/api/orders*');
  await board.page.click('#reload'); await board.until('done');
  expect(await board.page.locator('.alert').count()).toBe(0);
});

test('a field can be left out of Long text, apart from Missing data', async () => {
  const board = await open('/fetch'), { page } = board;
  await page.getByRole('button', { name: 'Longer fields (2)' }).click();
  await page.locator('#long-fields').getByRole('switch', { name: 'data[].title' }).click();
  await board.until('simulating'); await board.until('done');
  expect(await text(board.view('long'))).toContain('Walnut desk lamp from Salem Salem Salem');
  expect(await text(board.view('missing'))).toContain('(no title) from (no city)');
  await page.getByRole('button', { name: 'Longer fields (1)' }).waitFor();
  await page.getByRole('button', { name: 'Emptied fields (2)' }).waitFor();
});

test('feedback opens the form with the versions filled in, and with nothing about the page', async () => {
  const asked: { url: string; referer?: string }[] = [];
  await b.ctx.route('https://github.com/**', (r) => { asked.push({ url: r.request().url(), referer: r.request().headers().referer }); return r.fulfill({ contentType: 'text/html', body: 'the form' }); });
  const board = await open('/fetch?customer=42');
  const [form] = await Promise.all([b.ctx.waitForEvent('page'), board.page.getByRole('link', { name: 'Send feedback' }).click()]);
  await form.getByText('the form').waitFor();
  expect(asked).toHaveLength(1);
  expect(asked[0].referer).toBeUndefined();
  const { origin, pathname, searchParams } = new URL(asked[0].url);
  expect([origin + pathname, [...searchParams.keys()]]).toEqual(['https://github.com/ivipin7/PageState/issues/new', ['template', 'version']]);
  expect(searchParams.get('version')).toMatch(/^PageStates \d+\.\d+\.\d+, (Edge|Chrome) \d+, \w+$/);
  expect(await form.evaluate(() => opener)).toBe(null);
  expect(await board.page.evaluate(() => (globalThis as any).session.phase)).toBe('done');
  await b.ctx.unroute('https://github.com/**');
});
