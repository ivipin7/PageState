// The views work on copies of the app's browser databases. Only a page of the same site can delete them.
// When the app's tab was closed before the board, there is no such page. A note remembers it until there is one.
const noteOf = (origin: string) => `copies ${origin}`;

export async function noteCopies(origin: string): Promise<void> { await chrome.storage.local.set({ [noteOf(origin)]: true }); }
export async function mayHaveCopies(origin: string): Promise<boolean> { return noteOf(origin) in (await chrome.storage.local.get(noteOf(origin))); }

/** Deletes the copies through a tab of the app, and forgets the note only when nothing is left. */
export async function deleteCopies(tabId: number): Promise<void> {
  const [answer] = await chrome.scripting.executeScript({ target: { tabId }, func: deleteHere }).catch(() => []);
  if (answer?.result) await chrome.storage.local.remove(noteOf(answer.result));
}

/** Runs inside the app's tab, so it can use nothing from this file. */
async function deleteHere(): Promise<string | null> {
  const copies = async () => (await indexedDB.databases()).map((d) => d.name!).filter((name) => name.startsWith('pagestates-copy:'));
  await Promise.all((await copies()).map((name) => new Promise((ok) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = ok; })));
  return (await copies()).length ? null : location.origin;
}
