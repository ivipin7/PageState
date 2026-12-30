// The browser rules: the safety net under the page script.
import { LOGOUT_PATTERN } from './core/requests.ts';

type Rule = chrome.declarativeNetRequest.Rule;
export type RuleKind = 'logout' | 'show' | 'save' | 'worker-logout' | 'worker-save';

const WRITES = ['post', 'put', 'patch', 'delete', 'other'] as const;
const EVERYWHERE = ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other'] as const;
/** Workers that belong to no tab, such as service workers and shared workers. */
const NO_TAB = -1;

export function makeRule(kind: RuleKind, id: number, tabId: number, hostname: string): Rule {
  const types = [...EVERYWHERE] as Rule['condition']['resourceTypes'];
  const methods = [...WRITES] as Rule['condition']['requestMethods'];
  switch (kind) {
    case 'logout': return { id, priority: 2, action: { type: 'block' }, condition: { tabIds: [tabId], regexFilter: LOGOUT_PATTERN, isUrlFilterCaseSensitive: false, resourceTypes: types } } as Rule;
    case 'save': return { id, priority: 2, action: { type: 'block' }, condition: { tabIds: [tabId], requestMethods: methods, resourceTypes: types } } as Rule;
    // A request that goes through a worker has no tab, so the two rules above miss it.
    case 'worker-logout': return { id, priority: 2, action: { type: 'block' }, condition: { tabIds: [NO_TAB], initiatorDomains: [hostname], regexFilter: LOGOUT_PATTERN, isUrlFilterCaseSensitive: false, resourceTypes: types } } as Rule;
    case 'worker-save': return { id, priority: 2, action: { type: 'block' }, condition: { tabIds: [NO_TAB], initiatorDomains: [hostname], requestMethods: methods, resourceTypes: types } } as Rule;
    case 'show': return { id, priority: 1, action: { type: 'modifyHeaders', responseHeaders: ['x-frame-options', 'content-security-policy'].map((header) => ({ header, operation: 'remove' })) }, condition: { tabIds: [tabId], resourceTypes: ['sub_frame'] } } as Rule;
  }
}

const noteOf = (tabId: number) => `rules:${tabId}`;
const newId = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2_000_000_000);

/** Turns rules on, and resolves only when the browser lists every one of them. */
export async function turnOn(kinds: RuleKind[], tabId: number, hostname: string): Promise<number[]> {
  const rules = kinds.map((kind) => makeRule(kind, newId(), tabId, hostname));
  const ids = rules.map((r) => r.id);
  const note = noteOf(tabId);
  const known = ((await chrome.storage.session.get(note))[note] as number[] | undefined) ?? [];
  // Note them first, so that they are cleaned up even if this page closes right now.
  await chrome.storage.session.set({ [note]: [...known, ...ids] });
  await chrome.declarativeNetRequest.updateSessionRules({ addRules: rules });
  if (!(await areOn(ids))) throw new Error('The browser did not turn on every rule');
  return ids;
}

export async function areOn(ids: number[]): Promise<boolean> {
  const on = new Set((await chrome.declarativeNetRequest.getSessionRules()).map((r) => r.id));
  return ids.length > 0 && ids.every((id) => on.has(id));
}

export async function turnOff(ids: number[]): Promise<void> {
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids });
}

/** Removes everything that belongs to a board tab, including rules left by an earlier board in the same tab. */
export async function turnOffAll(tabId: number): Promise<void> {
  const note = noteOf(tabId);
  const known = ((await chrome.storage.session.get(note))[note] as number[] | undefined) ?? [];
  const left = (await chrome.declarativeNetRequest.getSessionRules()).filter((r) => r.condition.tabIds?.includes(tabId)).map((r) => r.id);
  await turnOff([...new Set([...known, ...left])]);
  await chrome.storage.session.remove(note);
}

export async function boardTabs(): Promise<number[]> {
  return Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith('rules:')).map((k) => Number(k.slice(6)));
}
