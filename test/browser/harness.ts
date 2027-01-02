// Starts a real browser with the built extension, and opens a board the way a click does.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Frame, type Page } from 'playwright-core';
import type { State } from '../../src/core/states.ts';

export const CHANNEL = process.env.PS_BROWSER ?? 'msedge';
/** A real window, outside the screen. Some problems with the mouse are far more common there than in a browser without one. */
const WINDOW = process.env.PS_WINDOW ? ['--window-position=-4000,0', '--force-device-scale-factor=1'] : [];

export interface Browser { ctx: BrowserContext; id: string; closeTabs(): Promise<void>; load(path: string): Promise<string>; close(): Promise<void> }
/** With `hasAgreed`, the question on the first screen was already answered, so a board opens at once. */
export async function startBrowser({ hasAgreed = true } = {}): Promise<Browser> {
  const dir = mkdtempSync(join(tmpdir(), 'pagestates-test-'));
  mkdirSync(join(dir, 'Default'));
  writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
  const ctx = await chromium.launchPersistentContext(dir, { channel: CHANNEL, headless: !WINDOW.length, viewport: { width: 1500, height: 1000 }, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging', ...WINDOW] });
  const cdp = await ctx.browser()!.newBrowserCDPSession();
  const load = async (path: string) => ((await cdp.send('Extensions.loadUnpacked' as any, { path: resolve(path) })) as any).id as string;
  const id = await load('dist');
  if (hasAgreed) await forgetChoices({ ctx, id });
  // Boards first, so that the background can clean up through the app's own tab.
  const closeTabs = async () => { const all = ctx.pages(); for (const p of [...all.filter((x) => x.url().startsWith('chrome-extension:')), ...all.filter((x) => !x.url().startsWith('chrome-extension:') && x.url() !== 'about:blank')]) await p.close(); };
  return { ctx, id, load, closeTabs, close: async () => { await ctx.close(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ } } };
}

export async function openApp(b: Browser, url: string): Promise<Page> {
  const page = await b.ctx.newPage();
  await page.goto(url);
  await ready(page.mainFrame());
  return page;
}
export const ready = (f: Frame) => f.waitForFunction(() => document.title === 'ready', null, { timeout: 15_000 });

export interface Board { page: Page; view(state: State): Frame; until(phase: string): Promise<void>; blocked(state: State): Promise<string[]> }
export async function openBoard(b: Browser, url: string, until: string | null = 'done'): Promise<Board> {
  const page = await b.ctx.newPage();
  await page.goto(`chrome-extension://${b.id}/board.html`);
  const tab = await page.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id ?? '', url);
  await page.goto(`chrome-extension://${b.id}/board.html?${new URLSearchParams({ url, tab: String(tab) })}`);
  await page.waitForFunction(() => (globalThis as any).session || document.querySelector('.alone, .welcome'));
  const board: Board = {
    page,
    view: (state) => { const f = page.frames().find((x) => x.name().startsWith(`pagestates:${state}:`)); if (!f) throw new Error(`No ${state} view`); return f; },
    until: async (phase) => {
      await page.waitForFunction((p) => { const s = (globalThis as any).session; return s.phase === p || s.phase === 'stopped'; }, phase, { timeout: 30_000 });
      const s = await page.evaluate(() => ({ phase: (globalThis as any).session.phase, problem: (globalThis as any).session.problem }));
      if (s.phase !== phase) throw new Error(`The board stopped: ${s.problem}`);
    },
    blocked: (state) => page.evaluate((s) => (globalThis as any).session.views.get(s).blocked.map((x: any) => x.what), state),
  };
  if (until) await board.until(until);
  return board;
}
export const text = async (f: Frame) => (await f.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim();
export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Clicks inside a live page with the real mouse, at the place where the element is on the board. */
export async function clickIn(board: Board, state: State, selector: string, { isOpen = true } = {}) {
  const at = await board.view(state).evaluate((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, selector);
  const frame = await board.page.evaluate((s) => { const f = [...document.querySelectorAll('iframe')].find((x) => x.name.startsWith(`pagestates:${s}:`))!; const r = f.getBoundingClientRect(); return { x: r.x, y: r.y, scale: r.width / f.clientWidth }; }, state);
  const x = frame.x + at.x * frame.scale, y = frame.y + at.y * frame.scale;
  if (isOpen) {
    // A view that just opened gets the mouse a moment later. Move it until the page notices.
    await board.view(state).evaluate(() => { (window as any).felt = false; addEventListener('mousemove', () => { (window as any).felt = true; }, { once: true }); });
    for (let i = 0; !(await board.view(state).evaluate(() => (window as any).felt)); i++) { if (i > 100) throw new Error(`${state} never got the mouse`); await board.page.mouse.move(x + (i % 2), y); await sleep(30); }
  }
  await board.page.mouse.click(x, y);
}
export const says = (page: Page, words: string) => page.getByText(words, { exact: false }).first().waitFor({ timeout: 12_000 });
/** Forgets the choices that an earlier test saved, but not that the question on the first screen was answered. */
export async function forgetChoices({ ctx, id }: Pick<Browser, 'ctx' | 'id'>) { const p = await ctx.newPage(); await p.goto(`chrome-extension://${id}/board.html`); await p.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ agreedTo: 2 }); while (!(await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === 'trail')) await new Promise((ok) => setTimeout(ok, 20)); }); await p.close(); }
/** What stands out in each view, once every view had its time. */
export async function warnings(board: Board, wait = true): Promise<Record<string, string[]>> {
  if (wait) { await board.page.waitForFunction(() => (globalThis as any).session.isSettled, null, { timeout: 25_000 }); await sleep(300); }
  return board.page.evaluate(() => Object.fromEntries([...(globalThis as any).session.warnings].map(([state, all]: any) => [state, all.map((w: any) => w.text)])));
}
