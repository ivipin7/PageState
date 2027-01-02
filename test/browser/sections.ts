// What the tests about sections share.
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import type { Page } from 'playwright-core';
import { STATES, type State } from '../../src/core/states.ts';
import { startSections, type SectionServer } from '../apps/sections.ts';
import { clickIn, openApp, openBoard, sleep, startBrowser, type Board, type Browser } from './harness.ts';

export const SETTINGS = 'nav > :nth-child(3)'; // in the sample app
export function setUp() {
  const t = {} as { b: Browser; server: SectionServer };
  beforeAll(async () => { [t.b, t.server] = await Promise.all([startBrowser(), startSections()]); });
  afterAll(async () => { await t.b?.close(); await t.server?.close(); });
  afterEach(() => t.b.closeTabs());
  beforeEach(() => { t.server.writes.length = t.server.reads.length = 0; });
  return {
    get b() { return t.b; }, get server() { return t.server; },
    /** Opens the app, clicks these one after the other, and then opens a board. */
    async after(path: string, ...names: string[]): Promise<{ app: Page; board: Board }> {
      const app = await openApp(t.b, t.server.origin + path);
      for (const name of names) { await click(app, name); await sleep(250); }
      return { app, board: await openBoard(t.b, app.url()) };
    },
  };
}
export const click = (page: Page, name: string) => page.locator('nav > *, main button, #burger, dialog button').filter({ hasText: name, visible: true }).first().click();
export const heads = async (board: Board, states: readonly State[] = STATES) => [...new Set(await Promise.all(states.map((s) => board.view(s).evaluate(() => document.querySelector('h1')?.textContent ?? 'nothing'))))];
export const steps = (board: Board): Promise<string[]> => board.page.evaluate(() => (globalThis as any).session.place.steps.map((s: any) => s.name));
export const note = async (board: Board, state: State) => (await board.page.locator(`#card-${state} .note`).innerText({ timeout: 3_000 }).catch(() => '')).trim();
/** Clicks in a view at full size, as a person does, and goes back to all six. */
export async function clickAt(board: Board, state: State, selector: string, goBack = true) {
  await board.page.evaluate((s) => (globalThis as any).session.show(s), state); await sleep(300);
  await clickIn(board, state, selector); await sleep(900);
  if (goBack) { await board.page.evaluate(() => (globalThis as any).session.show(null)); await sleep(200); }
}
