// The page scripts. They are registered only while a board is open, and never outlive the browser session.
const PAGE = 'page', PREPARE = 'prepare';

export async function addScripts(): Promise<void> {
  const matches = ['http://localhost/*', 'https://localhost/*', 'http://127.0.0.1/*', 'https://127.0.0.1/*'];
  const shared = { matches, allFrames: true, runAt: 'document_start' as const, persistAcrossSessions: false };
  const there = new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
  const wanted: chrome.scripting.RegisteredContentScript[] = [
    { ...shared, id: PAGE, js: ['page.js'], world: 'MAIN', matchOriginAsFallback: true },
    { ...shared, id: PREPARE, js: ['prepare.js'], world: 'ISOLATED' },
  ];
  // Two boards may start at the same moment, so "already registered" is fine.
  for (const script of wanted) if (!there.has(script.id)) await chrome.scripting.registerContentScripts([script]).catch((e) => { if (!/duplicate/i.test(String(e))) throw e; });
}
export async function removeScripts(): Promise<void> {
  const there = (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id);
  if (there.length) await chrome.scripting.unregisterContentScripts({ ids: there });
}
