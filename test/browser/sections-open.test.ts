// Sections without an address of their own: all six views open where the user's tab is.
import { expect, test } from 'vitest';
import { sleep, text, warnings } from './harness.ts';
import { heads, setUp, steps } from './sections.ts';

const t = setUp();

test('all six views open on the section that the tab shows, and stay there', async () => {
  const { app, board } = await t.after('/', 'Settings');
  expect(await heads(board)).toEqual(['Settings']);
  expect(await steps(board)).toEqual(['Settings']);
  expect(await board.page.locator('#address').innerText()).toMatch(/\/ › Settings$/);
  expect(await text(board.view('empty'))).toContain('No devices are connected');
  expect(await text(board.view('slow'))).toContain('Loading your devices…');
  expect(await text(board.view('error'))).toContain('Your devices did not load. Try again later.');
  expect(await warnings(board)).toEqual({});
  // Loading again goes back to the section, not to the start page.
  await board.page.evaluate(() => (globalThis as any).session.chooseRequest('GET /api/orders', false)); await sleep(700); await board.until('done');
  expect(await heads(board)).toEqual(['Settings']);
  await board.page.click('#reload'); await sleep(200); await board.until('done');
  expect(await heads(board)).toEqual(['Settings']);
  expect(await app.locator('h1').textContent()).toBe('Settings');
  expect(t.server.writes).toEqual([]);
});

test('after another click in the tab, Reload all goes there', async () => {
  const { app, board } = await t.after('/', 'Settings');
  await app.bringToFront(); await app.locator('nav > *').first().click(); await sleep(300); await app.locator('nav > :nth-child(2)').click(); await sleep(300); await board.page.bringToFront();
  await board.page.click('#reload'); await sleep(200); await board.until('done');
  expect(await heads(board)).toEqual(['Messages']);
});
