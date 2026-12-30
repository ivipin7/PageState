// Starts a real browser with the built extension, and opens a board the way a click does.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Frame, type Page } from 'playwright-core';
import type { State } from '../../src/core/states.ts';

export const CHANNEL = process.env.PS_BROWSER ?? 'msedge';

export interface Browser { ctx: BrowserContext; id: string; closeTabs(): Promise<void>; load(path: string): Promise<string>; close(): Promise<void> }
export async function startBrowser(): Promise<Browser> {
  const dir = mkdtempSync(join(tmpdir(), 'pagestates-test-'));
  mkdirSync(join(dir, 'Default'));
  writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
  const ctx = await chromium.launchPersistentContext(dir, { channel: CHANNEL, headless: true, viewport: { width: 1500, height: 1000 }, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'] });
  const cdp = await ctx.browser()!.newBrowserCDPSession();
  const load = async (path: string) => ((await cdp.send('Extensions.loadUnpacked' as any, { path: resolve(path) })) as any).id as string;
  const id = await load('dist');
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
