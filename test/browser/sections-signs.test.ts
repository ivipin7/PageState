// Small signs of where the tab is: a few words in a big page, which tab is chosen, a menu that nobody can see now.
import { expect, test } from 'vitest';
import { openApp, openBoard, sleep, warnings, type Board } from './harness.ts';
import { click, heads, setUp, steps } from './sections.ts';

const t = setUp();
const isElsewhere = (board: Board) => board.page.locator('#elsewhere').isVisible();
const chosen = async (board: Board) => [...new Set(await Promise.all((['original', 'empty', 'slow', 'error', 'long', 'missing'] as const).map((s) => board.view(s).evaluate(() => document.querySelector('[aria-selected=true]')!.textContent))))];

test('two sections that differ in only a few words of a big page', async () => {
  const { board } = await t.after('/?text=big', 'Settings');
  expect([await heads(board), await steps(board), await isElsewhere(board)]).toEqual([['Settings'], ['Settings'], false]);
  expect(await warnings(board)).toEqual({});
});

// Some libraries move the focus first, and some choose the tab first.
test.each([['tabs', 'Settings'], ['twins', 'Orders']])('tabs that open with the arrow keys: %s', async (menu, title) => {
  const app = await openApp(t.b, `${t.server.origin}/?menu=${menu}`);
  await app.locator('[role=tab]').first().focus(); await app.keyboard.press('ArrowRight'); await app.keyboard.press('ArrowRight'); await sleep(300);
  const board = await openBoard(t.b, app.url());
  expect([await heads(board), await chosen(board), await isElsewhere(board)]).toEqual([[title], ['Settings'], false]);
});

test('two tabs with the same text: the chosen one is chosen in every view', async () => {
  const { board } = await t.after('/?menu=twins', 'Settings');
  expect([await heads(board), await chosen(board)]).toEqual([['Orders'], ['Settings']]);
});

test('a menu that opens only under the mouse', async () => {
  const app = await openApp(t.b, `${t.server.origin}/?menu=over`);
  await app.locator('nav').hover(); await click(app, 'Settings'); await app.mouse.move(600, 500); await sleep(300);
  const board = await openBoard(t.b, app.url());
  expect([await heads(board), await isElsewhere(board)]).toEqual([['Settings'], false]);
});
