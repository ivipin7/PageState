// "Bring the other views here": the user goes somewhere in one view, and the others follow.
import { expect, test } from 'vitest';
import { STATES } from '../../src/core/states.ts';
import { sleep, warnings } from './harness.ts';
import { clickAt, heads, setUp, SETTINGS, steps } from './sections.ts';

const t = setUp();
const bring = (page: import('playwright-core').Page) => page.locator('.bring');

test.each(['error', 'original'] as const)('the other views follow %s to a section', async (from) => {
  const { board } = await t.after('/');
  expect(await bring(board.page).count()).toBe(0);
  await clickAt(board, from, SETTINGS, false);
  expect(await bring(board.page).count()).toBe(1);
  await bring(board.page).click(); await sleep(200); await board.until('done');
  expect(await heads(board)).toEqual(['Settings']);
  expect(await bring(board.page).count()).toBe(0);
  expect(await warnings(board)).toEqual({});
  // They stay there, because the tab has not moved.
  await board.page.keyboard.press('Escape'); await board.page.evaluate(() => (globalThis as any).session.show(null));
  await board.page.click('#reload'); await sleep(200); await board.until('done');
  expect([await heads(board), await steps(board)]).toEqual([['Settings'], ['Settings']]);
  expect(t.server.writes).toEqual([]);
});

test('a click that leads nowhere does not offer to bring the others', async () => {
  const { board } = await t.after('/', 'Settings');
  for (const s of ['original', 'long'] as const) { await clickAt(board, s, 'h1', false); expect(await bring(board.page).count(), s).toBe(0); }
});

test('the other views follow to another address', async () => {
  const { board } = await t.after('/');
  await clickAt(board, 'missing', 'nav > :nth-child(6)', false); // Help
  await bring(board.page).click(); await sleep(200); await board.until('done');
  expect(await heads(board)).toEqual(['Help']);
  expect(await Promise.all(STATES.map((s) => board.view(s).evaluate(() => location.pathname)))).toEqual(STATES.map(() => '/help'));
  await board.page.evaluate(() => (globalThis as any).session.show(null));
  expect(await board.page.locator('#address').innerText()).toMatch(/\/help$/);
});
