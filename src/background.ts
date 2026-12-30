// Opens a board, and cleans up after it. It keeps nothing in memory, so the browser may stop it at any time.
import { boardTabs, turnOffAll } from './rules.ts';
import { removeScripts } from './scripts.ts';

chrome.action.onClicked.addListener(async (tab) => {
  const query = new URLSearchParams({ url: tab.url ?? '', tab: String(tab.id ?? '') });
  await chrome.tabs.create({ url: `board.html?${query}`, index: tab.index + 1, openerTabId: tab.id });
});

chrome.tabs.onRemoved.addListener((tabId) => void cleanUp(tabId));
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== 'complete' || !(await boardTabs()).includes(tabId)) return;
  // A board that is still there, or was reloaded, looks after its own rules.
  const pages = await chrome.runtime.getContexts({ tabIds: [tabId] });
  if (!pages.some((p) => p.documentUrl?.startsWith(chrome.runtime.getURL('board.html')))) await cleanUp(tabId);
});

async function cleanUp(tabId: number) {
  if (!(await boardTabs()).includes(tabId)) return;
  await turnOffAll(tabId);
  if ((await boardTabs()).length) return;
  await removeScripts();
  // The views kept copies of the app's databases. Only a page of the same site can remove them.
  for (const tab of await chrome.tabs.query({ url: ['*://localhost/*', '*://127.0.0.1/*'] })) {
    if (tab.id) void chrome.scripting.executeScript({ target: { tabId: tab.id }, func: removeCopies }).catch(() => {});
  }
}

async function removeCopies() {
  for (const { name } of await indexedDB.databases()) if (name?.startsWith('pagestates-copy:')) indexedDB.deleteDatabase(name);
}
