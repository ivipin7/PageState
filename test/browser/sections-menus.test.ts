// Menus that work in other ways, and views that cannot get there.
import { expect, test } from 'vitest';
import { openApp, openBoard, sleep, warnings } from './harness.ts';
import { click, heads, note, setUp, steps } from './sections.ts';

const t = setUp();

test.each(['box', 'down'])('a menu of boxes, or one that reacts when the button goes down: %s', async (menu) => {
  const { board } = await t.after(`/?menu=${menu}`, 'Settings');
  expect(await heads(board)).toEqual(['Settings']);
});

test('a narrow tab opens its menu first, which the wide views do not need', async () => {
  const app = await openApp(t.b, `${t.server.origin}/`);
  await app.setViewportSize({ width: 500, height: 900 });
  await click(app, 'Menu'); await sleep(200); await click(app, 'Settings'); await sleep(300);
  const board = await openBoard(t.b, app.url());
  expect([await heads(board), await steps(board)]).toEqual([['Settings'], ['Settings']]);
});

test('two buttons with the same name, of which one needs data: the one in the menu is found in every view', async () => {
  const { board } = await t.after('/?menu=twice', 'Settings');
  expect(await board.view('empty').evaluate(() => document.querySelectorAll('main p button').length)).toBe(0);
  expect(await heads(board)).toEqual(['Settings']);
  for (const s of ['empty', 'slow', 'error'] as const) expect(await note(board, s)).not.toContain('Could not get');
});

test('a view that cannot get there says so, and is not compared with the others', async () => {
  const { board } = await t.after('/?menu=data', 'Settings'); // without its data, this app has no menu
  expect(await heads(board, ['original', 'empty', 'long', 'missing'])).toEqual(['Settings']);
  expect(await heads(board, ['slow', 'error'])).toEqual(['Orders']);
  expect(await warnings(board)).toEqual({});
  for (const s of ['slow', 'error'] as const) expect(await note(board, s)).toBe('Could not get to the same place: “Settings” was not there.');
  expect(await board.page.locator('#status').innerText()).toBe('Not every view could be checked. Look through the views yourself.');
  // The button comes with the data, and then the view goes there by itself.
  await board.page.click('#finish'); await board.view('slow').getByText('Old phone').waitFor({ timeout: 8_000 });
  await board.page.waitForFunction(() => (globalThis as any).session.views.get('slow').lost === null, null, { timeout: 5_000 }); await sleep(100);
  expect(await note(board, 'slow')).toBe('');
});
