// The scripts that run in pages. The ones for the views are registered only while a board is open, and never outlive the
// browser session. The one that remembers clicks stays, from the moment the user agreed to it.
const PAGE = 'page', PREPARE = 'prepare', TRAIL = 'trail';
const matches = ['http://localhost/*', 'https://localhost/*', 'http://127.0.0.1/*', 'https://127.0.0.1/*'];
const registered = async () => new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
// Two boards may start at the same moment, so "already registered" is fine.
const register = (script: chrome.scripting.RegisteredContentScript) => chrome.scripting.registerContentScripts([script]).catch((e) => { if (!/duplicate/i.test(String(e))) throw e; });

export async function addScripts(): Promise<void> {
  const shared = { matches, allFrames: true, runAt: 'document_start' as const, persistAcrossSessions: false };
  const there = await registered();
  const wanted: chrome.scripting.RegisteredContentScript[] = [
    { ...shared, id: PAGE, js: ['page.js'], world: 'MAIN', matchOriginAsFallback: true },
    { ...shared, id: PREPARE, js: ['prepare.js'], world: 'ISOLATED' },
  ];
  for (const script of wanted) if (!there.has(script.id)) await register(script);
}
export async function removeScripts(): Promise<void> {
  const there = await registered(), ids = [PAGE, PREPARE].filter((id) => there.has(id));
  if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
}

/** Remembers clicks from now on, also in the tabs that are open already. Only after the user agreed. */
export async function addTrail(): Promise<void> {
  if (!(await registered()).has(TRAIL)) await register({ matches, id: TRAIL, js: ['trail.js'], runAt: 'document_start', persistAcrossSessions: true });
  const tabs = await chrome.tabs.query({ url: ['*://localhost/*', '*://127.0.0.1/*'] });
  await Promise.all(tabs.map(({ id }) => id && chrome.scripting.executeScript({ target: { tabId: id }, files: ['trail.js'] }).catch(() => {})));
}
