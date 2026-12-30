import { afterAll, afterEach, beforeAll, beforeEach, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { tryEverythingWithoutThePageScript } from './every-save.ts';
import { startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = 0; });

test.each(['/fetch', '/sharedworker', '/serviceworker'])('the browser rules alone also stop everything: %s', (path) => tryEverythingWithoutThePageScript(b, server, path));
