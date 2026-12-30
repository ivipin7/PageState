import { afterAll, afterEach, beforeAll, beforeEach, test } from 'vitest';
import { startServer, type TestServer } from '../apps/server.ts';
import { tryEverythingInTheViews } from './every-save.ts';
import { startBrowser, type Browser } from './harness.ts';

let b: Browser, server: TestServer;
beforeAll(async () => { [b, server] = await Promise.all([startBrowser(), startServer()]); });
afterAll(async () => { await b?.close(); await server?.close(); });
afterEach(() => b.closeTabs());
beforeEach(() => { server.writes.length = 0; });

test.each(['/sharedworker', '/serviceworker'])('no save or logout leaves any view: %s', (path) => tryEverythingInTheViews(b, server, path));
