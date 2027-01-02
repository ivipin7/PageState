// Which clicks are repeated, and which are not.
import { expect, test } from 'vitest';
import { openApp, openBoard, sleep } from './harness.ts';
import { click, heads, note, setUp, steps } from './sections.ts';

const t = setUp();
const isElsewhere = (page: import('playwright-core').Page) => page.locator('#elsewhere').isVisible();

test('a section inside a section needs both clicks, and a counter in a name does not matter', async () => {
  const { board } = await t.after('/', 'Messages', 'Settings', 'Privacy');
  expect(await heads(board)).toEqual(['Privacy']);
  expect((await steps(board)).slice(-2)).toEqual(['Settings', 'Privacy']);
});

test('nothing is repeated when the start page already shows the same, also after a popup', async () => {
  const { board } = await t.after('/', 'About', 'Close');
  expect(await steps(board)).toEqual([]);
  expect(await heads(board)).toEqual(['Orders']);
  for (const s of ['original', 'empty', 'error'] as const) expect(await board.view(s).evaluate(() => document.querySelector('dialog')!.open)).toBe(false);
  expect(await isElsewhere(board.page)).toBe(false);
});

test('saving is not repeated, and nothing reaches the server', async () => {
  const { board } = await t.after('/', 'Settings', 'Save changes');
  expect(t.server.writes).toEqual(['POST /save/settings']); // by the user, in their tab
  expect(await heads(board)).toEqual(['Settings']);
  expect(await steps(board)).toEqual(['Settings']);
  expect(t.server.writes).toHaveLength(1);
});

test('a section that asks for its data with a POST opens, and Original says what it did not get', async () => {
  const { board } = await t.after('/', 'Reports');
  expect(await heads(board)).toEqual(['Reports']);
  expect(t.server.writes).toEqual(['POST /query']); // the tab
  expect(await note(board, 'original')).toBe('This view asked for something new, so part of it may look wrong.');
});

test('signing out is never repeated, and the board says that the tab shows something else', async () => {
  const { board } = await t.after('/', 'Log out');
  expect(t.server.writes).toEqual(['POST /api/logout']);
  expect(await heads(board)).toEqual(['Orders']);
  expect(await isElsewhere(board.page)).toBe(true);
  expect(t.server.writes).toHaveLength(1);
});

test('clicks before a new address are in the address already', async () => {
  const app = await openApp(t.b, `${t.server.origin}/`);
  await click(app, 'Settings'); await sleep(200); await click(app, 'Help'); await sleep(200);
  let board = await openBoard(t.b, app.url());
  expect(new URL(app.url()).pathname).toBe('/help');
  expect([await heads(board), await steps(board)]).toEqual([['Help'], []]);
  await board.page.close(); await click(app, 'Privacy'); await sleep(200);
  board = await openBoard(t.b, app.url());
  expect([await heads(board), await steps(board)]).toEqual([['Privacy'], ['Privacy']]);
});
