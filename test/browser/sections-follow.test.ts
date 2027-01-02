// The board follows the tab: also when it was still loading, went to another address, or can only be followed in part.
import { expect, test } from 'vitest';
import { openApp, openBoard, sleep } from './harness.ts';
import { click, heads, note, setUp, steps } from './sections.ts';

const t = setUp();

test('a section chosen from a list cannot be repeated, and the board says so, also in a big page and after Reload all', async () => {
  const app = await openApp(t.b, `${t.server.origin}/?menu=pick&text=big`);
  await app.locator('select').selectOption('Settings'); await sleep(300);
  const board = await openBoard(t.b, app.url());
  expect([await heads(board), await board.page.locator('#elsewhere').isVisible()]).toEqual([['Orders'], true]);
  await board.page.click('#reload'); await sleep(200); await board.until('done'); await sleep(200);
  expect(await board.page.locator('#elsewhere').isVisible()).toBe(true);
  // Back at the start in the tab, there is nothing to say any more.
  await app.locator('select').selectOption('Dashboard'); await sleep(300);
  await board.page.click('#reload'); await sleep(200); await board.until('done'); await sleep(200);
  expect(await board.page.locator('#elsewhere').isVisible()).toBe(false);
});

test('a tab that was still loading when the board opened is not somewhere else', async () => {
  const app = await openApp(t.b, `${t.server.origin}/?text=late`);
  await click(app, 'Settings'); await sleep(200);
  const board = await openBoard(t.b, app.url());
  expect([await heads(board), await board.page.locator('#elsewhere').isVisible()]).toEqual([['Settings'], false]);
});

test('after the tab went to another address, Reload all goes there too', async () => {
  const { app, board } = await t.after('/');
  await app.bringToFront(); await click(app, 'Help'); await sleep(200); await click(app, 'Privacy'); await sleep(300); await board.page.bringToFront();
  await board.page.click('#reload'); await sleep(200); await board.until('done');
  expect([await heads(board), await steps(board)]).toEqual([['Privacy'], ['Privacy']]);
  expect(await board.page.locator('#address').innerText()).toMatch(/\/help › Privacy$/);
});

test('a view that cannot follow names the place, not the first button on the way', async () => {
  const { board } = await t.after('/?menu=data');
  await board.page.evaluate(() => (globalThis as any).session.show('missing')); await sleep(300);
  for (const n of [2, 3]) { const view = board.view('missing'); const at = await view.locator(`nav > :nth-child(${n})`).boundingBox(); await board.page.mouse.click(at!.x + 5, at!.y + 5); await sleep(700); }
  await board.page.locator('.bring').click(); await sleep(200); await board.until('done');
  for (const s of ['slow', 'error'] as const) expect(await note(board, s)).toBe('Could not get to the same place: “Settings” was not there.');
});

test.each([['clock', true], ['news', false]])('a page that never stops to change, %s: numbers alone do not keep it from being quiet', async (kind, isFast) => {
  const app = await openApp(t.b, `${t.server.origin}/?text=${kind}`);
  await click(app, 'Settings'); await sleep(300);
  const board = await openBoard(t.b, app.url(), null);
  await board.page.waitForFunction(() => (globalThis as any).session.views.get('original')?.ready);
  const from = Date.now();
  await board.page.waitForFunction(() => (globalThis as any).session.phase !== 'loading');
  const waited = Date.now() - from;
  await board.until('done');
  expect([await heads(board, ['original', 'empty']), await board.page.locator('#elsewhere').isVisible()]).toEqual([['Settings'], false]);
  if (isFast) expect(waited).toBeLessThan(8_000); else expect(waited).toBeGreaterThan(8_000);
});
