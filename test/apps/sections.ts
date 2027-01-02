// An app that keeps its sections only in memory: the address is the same in all of them.
// ?bug= puts one real problem into Settings. ?menu= changes how the menu works. ?text=big adds a lot of text to every section, late adds some after a while, clock shows the time, and news never stops to change.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const DATA: Record<string, string[]> = { '/api/orders': ['Blue chair', 'Green lamp', 'Oak table'], '/api/devices': ['Office laptop', 'Kitchen tablet', 'Old phone'], '/api/talks': ['Mira asks about the lamp', 'Jon says thank you'] };
const PAGE = `<!doctype html><meta charset="utf-8"><title>loading</title><style>@media (min-width: 900px) { #burger { display: none } } @media (max-width: 899px) { nav:not(.out) { display: none } } .box { cursor: pointer } .over { min-height: 30px } .over:not(:hover) > * { display: none }</style>
<button id="burger">Menu</button><nav></nav><main></main><input id="search" aria-label="Search"><label><input type="checkbox" id="dark">Dark</label><dialog><p>All about this shop and who made it</p><button>Close</button></dialog><script>
const q = new URLSearchParams(location.search), bug = q.get('bug'), menu = q.get('menu'), main = document.querySelector('main'), nav = document.querySelector('nav');
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('Status ' + r.status); return (await r.json()).data; };
const rows = (all, none, more = '') => all.length ? '<ul>' + all.map((o) => '<li>' + (bug === 'null' ? String(o.title) : o.title ?? 'No name') + more + '</li>').join('') + '</ul>' : '<p>' + none + '</p>';
let turn = 0;
async function section(top, url, wait, none, failed, more) { const mine = ++turn, show = (html) => { if (mine === turn) main.innerHTML = top + html; }; show('<p>' + wait + '</p>'); let all; try { all = await get(url); } catch { return show(bug === 'empty' && url === '/api/devices' ? rows([], none) : '<p>' + failed + '</p>'); } if (bug === 'crash' && url === '/api/devices') all.forEach((o) => o.title.trim()); show(rows(all, none, more)); }
const go = {
  Dashboard: () => section('<h1>Orders</h1>', '/api/orders', 'Loading orders…', 'You have no orders yet', 'Your orders did not load. Try again later.', ' <button>Open</button>'),
  Messages: () => section('<h1>Messages</h1><p>Talk with the people who bought something</p>', '/api/talks', 'Loading messages…', 'Nobody wrote to you yet', 'Your messages did not load. Try again later.'),
  Settings: () => section('<h1>Settings</h1><p>Change how the app looks and who can see your profile</p><button id="privacy">Privacy</button> <button id="store">Save changes</button>', '/api/devices', 'Loading your devices…', 'No devices are connected', 'Your devices did not load. Try again later.'),
  Reports: () => { main.innerHTML = '<h1>Reports</h1><p>How many things people bought this month</p>'; fetch('/query', { method: 'POST', body: 'reports' }); },
  About: () => document.querySelector('dialog').showModal(),
  Help: () => { if (location.pathname !== '/help') history.pushState({}, '', '/help'); main.innerHTML = '<h1>Help</h1><p>Ask us anything about your orders and we will answer soon</p><button id="privacy">Privacy</button>'; },
  'Log out': () => { fetch('/api/logout', { method: 'POST' }); main.innerHTML = '<h1>Good bye</h1>'; },
};
const isTabs = menu === 'tabs' || menu === 'twins', choose = (b) => { if (isTabs) for (const x of nav.children) x.setAttribute('aria-selected', x === b); };
if (menu === 'over') nav.className = 'over';
nav.onkeydown = (e) => { if (isTabs && e.key === 'ArrowRight') { const next = document.activeElement.nextSibling; if (menu === 'twins') { next.click(); next.focus(); } else { next.focus(); next.click(); } } };
const draw = (count) => { nav.replaceChildren(...Object.keys(go).map((name) => { const b = document.createElement(menu === 'box' ? 'div' : 'button'); b.className = 'box'; b.textContent = name + (name === 'Messages' && count ? ' ' + count : ''); b[menu === 'down' ? 'onmousedown' : 'onclick'] = () => { if (menu !== 'over') nav.className = ''; choose(b); go[menu === 'twins' ? 'Dashboard' : name](); }; return b; })); if (isTabs) { nav.setAttribute('role', 'tablist'); [...nav.children].forEach((x, i) => { x.setAttribute('role', 'tab'); x.tabIndex = i ? -1 : 0; }); choose(nav.firstChild); } if (menu === 'pick') { const s = document.createElement('select'); s.append(...Object.keys(go).map((n) => new Option(n))); s.onchange = () => go[s.value](); nav.replaceChildren(s); } };
document.addEventListener('click', (e) => { const on = e.target.id; if (on === 'burger') nav.className = 'out'; if (on === 'store') fetch('/save/settings', { method: 'POST' }); if (on === 'privacy') main.innerHTML = '<h1>Privacy</h1><p>Nobody else can see your address or your telephone number</p>'; if (e.target.textContent === 'Close') e.target.closest('dialog').close(); });
const more = () => document.body.insertAdjacentHTML('beforeend', Array.from({ length: 40 }, (_, i) => '<p>Part ' + 'abcdefgh'[i % 8] + ' of the long text about this shop and everything it sells to people</p>').join(''));
if (q.get('text') === 'big') more(); if (/clock|news/.test(q.get('text'))) { const p = document.body.appendChild(document.createElement('p')); setInterval(() => { p.textContent = q.get('text') === 'clock' ? 'Open for ' + Date.now() + ' ms' : 'News: ' + Math.random().toString(36).replace(/[^a-z]/g, ''); }, 100); } if (q.get('text') === 'late') setTimeout(more, 4000);
if (menu === 'twice') new MutationObserver(() => { if (main.querySelector('li') && !main.querySelector('p button')) main.insertAdjacentHTML('beforeend', '<p><button>Settings</button></p>'); }).observe(main, { childList: true });
if (menu === 'data') get('/api/orders').then(() => draw(0), () => {}); else { draw(0); get('/api/talks').then((t) => draw(t.length), () => draw(0)); }
Promise.resolve(location.pathname === '/help' ? go.Help() : go.Dashboard()).finally(() => { document.title = 'ready'; });
</script>`;

export interface SectionServer { origin: string; writes: string[]; reads: string[]; close(): Promise<void> }
export async function startSections(): Promise<SectionServer> {
  const writes: string[] = [], reads: string[] = [];
  const server = createServer((q, r) => {
    const { pathname } = new URL(q.url!, 'http://x');
    if (q.method !== 'GET') { writes.push(`${q.method} ${pathname}`); r.end('{}'); return; }
    if (DATA[pathname]) { reads.push(pathname); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ data: DATA[pathname].map((title, i) => ({ id: i + 1, title })) })); return; }
    r.setHeader('content-type', 'text/html'); r.end(PAGE);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, writes, reads, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }) };
}
