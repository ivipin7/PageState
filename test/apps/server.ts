// Small sample apps with known behaviour. The server writes down everything that reaches it.
import { build } from 'esbuild';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const ORDERS = [
  { id: 1, title: 'Blue ceramic mug', seller: { city: 'Erode' }, code: 'ORD-1' },
  { id: 2, title: 'Walnut desk lamp', seller: { city: 'Salem' }, code: 'ORD-2' },
  { id: 3, title: 'Linen notebook', seller: { city: 'Karur' }, code: 'ORD-3' },
];

const page = (body: string, script: string) => `<!doctype html><meta charset="utf-8"><title>loading</title><nav>Shop menu</nav>${body}<script type="module">${script}</script>`;

/** Every way to change something on a server. Each has its own name, so a leak can be traced. */
const SAVES = `
const other = 'http://127.0.0.1:' + location.port;
const blobWorker = () => URL.createObjectURL(new Blob(["onmessage = (e) => fetch(e.data, { method: 'POST' }).catch(() => {})"], { type: 'text/javascript' }));
window.saves = {
  fetch: () => fetch('/save/fetch', { method: 'POST', body: 'x' }),
  request: () => fetch(new Request('/save/request', { method: 'PUT', body: 'x' })),
  del: () => fetch('/save/delete', { method: 'DELETE' }),
  strange: () => fetch('/save/purge', { method: 'PURGE' }),
  xhr: () => new Promise((ok) => { const x = new XMLHttpRequest(); x.open('PATCH', '/save/xhr'); x.onloadend = ok; x.send('x'); }),
  syncXhr: () => { const x = new XMLHttpRequest(); x.open('POST', '/save/syncxhr', false); x.send('x'); },
  beacon: () => navigator.sendBeacon('/save/beacon', 'x'),
  otherSite: () => fetch(other + '/save/other', { method: 'POST', mode: 'no-cors', body: 'x' }),
  keepalive: () => fetch('/save/keepalive', { method: 'POST', keepalive: true }),
  worker: () => new Worker(blobWorker()).postMessage(location.origin + '/save/worker'),
  sharedWorker: () => new SharedWorker('/shared.js').port.postMessage(location.origin + '/save/sharedworker'),
  innerFrame: () => { const f = document.createElement('iframe'); document.body.append(f); return f.contentWindow.fetch(location.origin + '/save/innerframe', { method: 'POST' }); },
  innerPage: () => new Promise((ok) => { const f = document.createElement('iframe'); f.onload = () => ok(f.contentWindow.fetch('/save/innerpage', { method: 'POST' })); f.src = '/blank'; document.body.append(f); }),
  ping: () => { const a = document.createElement('a'); a.href = '#x'; a.ping = '/save/ping'; document.body.append(a); a.click(); },
  logoutPost: () => fetch('/api/logout', { method: 'POST' }),
  logoutGet: () => fetch('/api/logout'),
  logoutImage: () => { new Image().src = '/api/logout?image'; },
};
// These may replace the page, so they come last and one at a time.
window.leaving = {
  form: () => { const f = document.createElement('form'); f.method = 'post'; f.action = '/save/form'; document.body.append(f); f.requestSubmit(); },
  formSubmit: () => { const f = document.createElement('form'); f.method = 'post'; f.action = '/save/formsubmit'; document.body.append(f); f.submit(); },
  logoutLink: () => { const a = document.createElement('a'); a.href = '/logout'; document.body.append(a); a.click(); },
  logoutScript: () => { location.href = '/logout'; },
};
window.saveAll = async () => { for (const [name, save] of Object.entries(saves)) try { await Promise.race([save(), new Promise((ok) => setTimeout(ok, 150))]); } catch {} return Object.keys(saves).length; };
`;

const LIST = `
const list = document.querySelector('ul'), say = document.querySelector('output');
const show = (orders) => { list.replaceChildren(...orders.map((o) => { const li = document.createElement('li'); li.textContent = (o.title ?? '(no title)') + ' from ' + (o.seller.city ?? '(no city)') + ' ' + o.code; return li; })); say.textContent = orders.length ? '' : 'No orders yet'; };
`;
const LIST_BODY = '<h1>Orders</h1><ul></ul><output>Loading...</output>';

const PAGES: Record<string, string> = {
  '/blank': '<!doctype html><title>inner</title>',
  '/fetch': page(LIST_BODY, `${LIST}${SAVES}
    fetch('/api/seen', { method: 'POST' });
    fetch('/api/orders').then(async (r) => (r.ok ? show((await r.json()).data) : (say.textContent = 'Could not load your orders'))).catch(() => (say.textContent = 'You are offline')).finally(() => (document.title = 'ready'));`),
  '/xhr': page(LIST_BODY, `${LIST}${SAVES}
    const x = new XMLHttpRequest(); x.open('GET', '/api/orders'); x.responseType = 'json';
    x.onload = () => { if (x.status === 200) show(x.response.data); else say.textContent = 'Could not load your orders'; }; x.onloadend = () => (document.title = 'ready'); x.send();`),
  '/gql': page(LIST_BODY, `${LIST}${SAVES}
    const ask = (operationName, query) => fetch('/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ operationName, query }) });
    window.askNew = () => ask('Other', 'query Other { x }').then((r) => r.text());
    ask('Orders', 'query Orders { orders }').then(async (r) => (r.ok ? show((await r.json()).data.orders) : (say.textContent = 'Could not load your orders'))).finally(() => (document.title = 'ready'));`),
  '/serviceworker': page(LIST_BODY, `${LIST}${SAVES}
    window.installed = navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => {});
    fetch('/api/orders').then(async (r) => (r.ok ? show((await r.json()).data) : (say.textContent = 'Could not load your orders'))).finally(() => (document.title = 'ready'));`),
  '/sharedworker': page(LIST_BODY, `${LIST}${SAVES}
    window.shared = new SharedWorker('/shared.js');
    fetch('/api/orders').then(async (r) => (r.ok ? show((await r.json()).data) : (say.textContent = 'Could not load your orders'))).finally(() => (document.title = 'ready'));`),
  // Small pages for what the board has to say about itself.
  '/static': page('<h1>About us</h1><p>Nothing here comes from a request.</p>', "document.title = 'ready';"),
  '/shop': page('<h1></h1><p></p>', "fetch('/api/shop').then((r) => r.json()).then((s) => { document.querySelector('h1').textContent = s.title; }).finally(() => (document.title = 'ready'));"),
  '/loop': page(LIST_BODY, `${LIST}
    fetch('/api/orders').then((r) => r.json()).then(({ data }) => { while (data.some((o) => o.title === null)); show(data); }).catch(() => {}).finally(() => (document.title = 'ready'));`),
  '/links': page(`${LIST_BODY}<a id="tab" href="/static" target="_blank">New tab</a> <a id="away" href="http://example.test/">Another site</a> <button id="save">Save</button><dialog><input></dialog>`, `${LIST}
    document.querySelector('#save').onclick = () => fetch('/save/click', { method: 'POST' });
    fetch('/api/orders').then((r) => r.json()).then(({ data }) => show(data)).finally(() => (document.title = 'ready'));`),
  // Keeps its notes with a worker.
  '/notes': page('<h1>Notes</h1>', `
    const db = await new Promise((ok) => { const r = indexedDB.open('notes', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); });
    const worker = new Worker('/notes.js');
    window.write = (text) => new Promise((ok) => { worker.onmessage = () => ok('written'); worker.postMessage(text); setTimeout(() => ok('no answer'), 800); });
    window.writeWithNewWorker = (text) => new Promise((ok) => { const w = new Worker('/notes.js'); w.onmessage = () => ok('written'); w.postMessage(text); setTimeout(() => ok('no answer'), 800); });
    window.read = () => new Promise((ok) => { const q = db.transaction('kv').objectStore('kv').get('note'); q.onsuccess = () => ok(q.result); });
    fetch('/api/orders').finally(() => (document.title = 'ready'));`),
  '/late': page(LIST_BODY, `${LIST}
    fetch('/api/orders').then((r) => r.json()).then(({ data }) => show(data)).finally(() => (document.title = 'ready'));`),
  '/heavy': '<!doctype html><meta charset="utf-8"><title>loading</title><nav>Shop menu</nav><h1>Orders</h1><script type="module" src="/heavy.js"></script>',
  '/storage': page('<h1>Settings</h1>', `
    const open = () => new Promise((ok, no) => { const r = indexedDB.open('app', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = no; });
    const db = await open(); const act = (mode, f) => new Promise((ok, no) => { const t = db.transaction('kv', mode); const q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = no; });
    const heard = []; const channel = new BroadcastChannel('app'); channel.onmessage = (e) => heard.push(e.data); addEventListener('storage', (e) => heard.push('storage ' + e.key));
    const renew = async () => { const r = await fetch('/api/renew', { method: 'POST', body: sessionStorage.getItem('tabLogin') }); if (r.ok) { const { next } = await r.json(); if (next) sessionStorage.setItem('tabLogin', next); } else sessionStorage.removeItem('tabLogin'); };
    if (sessionStorage.getItem('tabLogin')) await renew();
    window.app = { renew, heard: () => heard,
      signIn: async () => { localStorage.setItem('login', 'real'); document.cookie = 'login=real'; await act('readwrite', (s) => s.put('real', 'login')); sessionStorage.setItem('tabLogin', await (await fetch('/api/first', { method: 'POST' })).text()); (await caches.open('c')).put('/c', new Response('real')); },
      signOut: async () => { localStorage.clear(); document.cookie = 'login=; max-age=0'; await act('readwrite', (s) => s.clear()); sessionStorage.clear(); await caches.delete('c'); channel.postMessage('signed out'); },
      read: async () => ({ local: localStorage.getItem('login'), cookie: /login=(\\w*)/.exec(document.cookie)?.[1] ?? null, database: (await act('readonly', (s) => s.get('login'))) ?? null, tab: sessionStorage.getItem('tabLogin') !== null }),
      cached: async () => (await (await caches.match('/c'))?.text()) ?? null };
    document.title = 'ready';`),
};

/** The code of a big app: it needs a while to arrive in every view, and one order without a title leaves the page blank. */
const HEAVY = `
const { data } = await (await fetch('/api/orders')).json();
document.body.replaceChildren();
document.body.append(...data.map((o) => Object.assign(document.createElement('p'), { textContent: o.title.toUpperCase() + ' is in our shop' })));
document.title = 'ready';`;

export interface TestServer { origin: string; writes: string[]; reads: string[]; pages: string[]; /** Another page to send at an address, as if somebody changed the code. */ instead: Map<string, string>; close(): Promise<void> }

export async function startServer(apps: Record<string, string> = {}): Promise<TestServer> {
  const writes: string[] = [], reads: string[] = [], pages: string[] = [], instead = new Map<string, string>();
  const bundles = new Map<string, string>();
  await Promise.all(Object.entries(apps).map(async ([name, code]) => {
    const r = await build({ stdin: { contents: code, loader: 'jsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'error' });
    bundles.set(`/${name}.js`, r.outputFiles[0].text);
  }));
  let login = 0, isBuilt = false;
  const server: Server = createServer((q, r) => {
    const asked = q.url!.split('?')[0], path = instead.get(asked) ?? asked;
    const send = (type: string, body: string, status = 200, more: Record<string, string> = {}) => { r.writeHead(status, { 'content-type': type, ...more }); r.end(body); };
    const json = (o: unknown, status = 200) => send('application/json', JSON.stringify(o), status);
    if (path === '/graphql') { let t = ''; q.on('data', (d) => (t += d)).on('end', () => { reads.push(`graphql ${/"operationName":"(\w+)/.exec(t)?.[1]}`); json({ data: { orders: ORDERS } }); }); return; }
    // Numbers for a dashboard, asked with POST. It saves nothing.
    if (path === '/api/numbers') { reads.push('numbers'); return json({ totals: { open: 4, closed: 2 }, late: [] }); }
    if (path === '/api/first') return send('text/plain', `login-${++login}`);
    // A login that may be used once. Using an old one signs everybody out, as strict servers do.
    if (path === '/api/renew') { let t = ''; q.on('data', (d) => (t += d)).on('end', () => (t === `login-${login}` ? json({ next: `login-${++login}` }) : (login = -1000, json({}, 401)))); return; }
    if (/log-?out/i.test(path) || q.method !== 'GET') { writes.push(`${q.method} ${q.url}`); return json({ ok: true }); }
    if (path.startsWith('/api/')) reads.push(q.url!);
    if (path === '/api/orders') return json({ data: ORDERS, total: ORDERS.length });
    if (path === '/api/shop') return json({ title: 'Tea shop', city: 'Erode' });
    if (path === '/api/unhurried') { setTimeout(() => json({ data: ORDERS }), 400); return; }
    if (path === '/api/more') return json({ data: ORDERS.slice(0, 2), total: 2 });
    if (path.startsWith('/_next/static/')) return json([{ regexp: '^/orders$', name: 'Every order page' }]);
    if (path === '/shared.js') return send('text/javascript', "onconnect = (e) => { e.ports[0].onmessage = (m) => fetch(m.data, { method: 'POST' }).catch(() => {}); };");
    if (path === '/notes.js') return send('text/javascript', "onmessage = (e) => { const r = indexedDB.open('notes', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(e.data, 'note'); t.oncomplete = () => { r.result.close(); postMessage('written'); }; }; };");
    // Like a development server that builds a page when it is asked for the first time.
    if (path === '/late' && !isBuilt) { setTimeout(() => { isBuilt = true; send('text/html', PAGES[path]); }, 11_500); return; }
    if (path === '/heavy.js') { setTimeout(() => send('text/javascript', HEAVY, 200, { 'cache-control': 'no-store' }), 4_500); return; }
    if (path === '/sw.js') return send('text/javascript', "oninstall = () => skipWaiting(); onactivate = (e) => e.waitUntil(clients.claim()); onfetch = (e) => { if (e.request.mode !== 'navigate') e.respondWith(fetch(e.request)); };");
    if (bundles.has(path)) return send('text/javascript', bundles.get(path)!);
    const html = PAGES[path] ?? (bundles.has(`${path}.js`) ? `<!doctype html><title>loading</title><nav>Shop menu</nav><div id="root"></div><script type="module" src="${path}.js"></script>` : undefined);
    if (html === undefined) return send('text/plain', 'not found', 404);
    pages.push(path);
    // Refuses to be framed, as many real apps do.
    send('text/html', html, 200, path === '/blank' ? {} : { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok).on('error', console.error));
  const both = createServer((q, r) => server.emit('request', q, r));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((ok) => both.listen(port, '::1', ok).on('error', () => ok()));
  return { origin: `http://localhost:${port}`, writes, reads, pages, instead, close: async () => { server.closeAllConnections(); both.closeAllConnections(); server.close(); both.close(); } };
}
