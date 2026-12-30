import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { SAVE_COUNT, tryEverythingInTheViews } from './every-save.ts';
import { openApp, sleep, startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = 0; });

test('the check itself works: in a normal tab, every one of these saves arrives', async () => {
  const page = await openApp(b, `${server.origin}/fetch`);
  server.writes.length = 0;
  expect(await page.evaluate(() => (window as any).saveAll())).toBe(SAVE_COUNT);
  await sleep(500);
  expect(new Set(server.writes).size).toBe(SAVE_COUNT);
});
test.each(['/fetch', '/xhr', '/gql'])('no save or logout leaves any view: %s', (path) => tryEverythingInTheViews(b, server, path));
