// Replaces the browser's ways to reach a server, in one window of a view.
import type { Asked } from '../core/match.ts';
import { isLogout } from '../core/requests.ts';
import type { Engine } from './engine.ts';
import { A_WORKER, type FromView } from './link.ts';

const DEV_PATH = /(^|\/)(ws|ng-cli-ws|sockjs-node|__webpack_hmr|_next\/(webpack-)?hmr|_next\/webpack-hmr|_nuxt\/?.*|__hmr|hmr)\/?$/;

const TOO_LONG = /time(d|-)? ?out/i;
const isTooLong = (reason: any) => TOO_LONG.test(`${reason?.name} ${reason?.code} ${reason?.message}`);

function describeBody(body: unknown): string {
  if (body == null) return '';
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof FormData) return JSON.stringify([...body].map(([k, v]) => [k, typeof v === 'string' ? v : `${v.name} ${v.size}`]));
  if (body instanceof Blob) return `[${body.size} bytes]`;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return `[${body.byteLength} bytes]`;
  return '[body]';
}

export function installNetwork(w: any, engine: Engine, tell: (m: FromView) => void): void {
  const simulated = engine.state !== 'original';
  const absolute = (url: unknown) => new URL(String(url), w.document.baseURI).href;
  const blocked = (what: string, why: string) => tell({ type: 'blocked', what, why });

  // ---------------------------------------------------------------- fetch
  const nativeFetch: typeof fetch = w.fetch.bind(w);
  w.fetch = async function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const request = new w.Request(input, init) as Request;
    if (!/^https?:/.test(request.url)) return nativeFetch(request);
    const body = init?.body != null ? describeBody(init.body) : request.body ? await request.clone().text() : '';
    const asked: Asked = { method: request.method, url: request.url, body, unreadable: request.mode === 'no-cors' };
    const stopped = new Promise<never>((_, no) => {
      const stop = () => { engine.stopsWaiting(asked, isTooLong(request.signal.reason)); no(request.signal.reason); };
      if (request.signal.aborted) stop(); else request.signal.addEventListener('abort', stop, { once: true });
    });
    stopped.catch(() => {});
    const run = async () => {
      await engine.mustWait(asked);
      const action = engine.decide(asked);
      return action === 'native' ? engine.native(asked, () => nativeFetch(request)) : engine.answer(action, asked, () => nativeFetch(request));
    };
    return Promise.race([run(), stopped]);
  };

  // ---------------------------------------------------------------- XMLHttpRequest
  // The page keeps a real XMLHttpRequest. Only when we answer it ourselves do its properties come from `Reply`.
  const X = w.XMLHttpRequest.prototype;
  const nat = { open: X.open, send: X.send, setRequestHeader: X.setRequestHeader, abort: X.abort, getResponseHeader: X.getResponseHeader, getAllResponseHeaders: X.getAllResponseHeaders };
  interface Reply { readyState: number; response: Response | null; bytes: ArrayBuffer; ended: boolean; timer?: number; asked?: Asked; start?: number }
  interface Call { method: string; url: string; isAsync: boolean; headers: [string, string][]; reply: Reply | null }
  const calls = new WeakMap<XMLHttpRequest, Call>();
  const replyOf = (x: XMLHttpRequest) => calls.get(x)?.reply ?? null;
  const fire = (x: XMLHttpRequest, type: string, size = 0) => x.dispatchEvent(type === 'readystatechange' ? new w.Event(type) : new w.ProgressEvent(type, { lengthComputable: size > 0, loaded: size, total: size }));
  const text = (r: Reply) => new TextDecoder().decode(r.bytes);

  const end = (x: XMLHttpRequest, reply: Reply, how: 'load' | 'error' | 'timeout' | 'abort') => {
    if (reply.ended) return;
    reply.ended = true; clearTimeout(reply.timer);
    // Before the page reacts. axios watches the time itself and stops the request then, so that counts as too long as well.
    if (reply.asked && how !== 'load') engine.stopsWaiting(reply.asked, how === 'timeout' || (x.timeout > 0 && performance.now() - reply.start! >= x.timeout * 0.9));
    if (how !== 'load') { reply.response = null; reply.bytes = new ArrayBuffer(0); }
    reply.readyState = 4; fire(x, 'readystatechange'); fire(x, how, reply.bytes.byteLength); fire(x, 'loadend', reply.bytes.byteLength);
  };
  const emulate = async (x: XMLHttpRequest, reply: Reply, get: () => Promise<Response>) => {
    if (x.timeout > 0) reply.timer = w.setTimeout(() => end(x, reply, 'timeout'), x.timeout);
    fire(x, 'loadstart');
    try {
      const response = await get();
      const bytes = await response.arrayBuffer();
      if (reply.ended) return;
      reply.response = response;
      reply.readyState = 2; fire(x, 'readystatechange');
      reply.bytes = bytes; reply.readyState = 3; fire(x, 'readystatechange'); fire(x, 'progress', bytes.byteLength);
      end(x, reply, 'load');
    } catch { end(x, reply, 'error'); }
  };
  X.open = function (this: XMLHttpRequest, method: string, url: string | URL, isAsync = true, ...rest: unknown[]) {
    const old = replyOf(this); if (old) { old.ended = true; clearTimeout(old.timer); }
    calls.set(this, { method: String(method).toUpperCase(), url: absolute(url), isAsync: !!isAsync, headers: [], reply: null });
    return nat.open.call(this, method, url, isAsync, ...rest);
  };
  X.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) { nat.setRequestHeader.call(this, name, value); calls.get(this)?.headers.push([name, value]); };
  X.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const call = calls.get(this);
    if (!call || !/^https?:/.test(call.url)) return nat.send.call(this, body);
    const asked: Asked = { method: call.method, url: call.url, body: describeBody(body) };
    const goNative = () => {
      const finished = engine.begin(asked);
      this.addEventListener('loadend', () => {
        if (!this.status) { finished(); return; }
        const headers = (nat.getAllResponseHeaders.call(this) as string).trim().split(/\r?\n/).filter(Boolean).map((l): [string, string] => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
        const content = this.responseType === '' || this.responseType === 'text' ? this.responseText : this.responseType === 'json' ? JSON.stringify(this.response) : this.response;
        const empty = [101, 204, 205, 304].includes(this.status);
        void engine.keep(asked, new Response(empty ? null : content, { status: this.status, statusText: this.statusText, headers })).finally(finished);
      }, { once: true });
      return nat.send.call(this, body);
    };
    const ask = () => nativeFetch(new w.Request(call.url, { method: call.method, headers: call.headers, credentials: this.withCredentials ? 'include' : 'same-origin' }));
    const wait = engine.mustWait(asked);
    if (!call.isAsync) {
      // A request that stops the page cannot be delayed or answered later, so only the choice "send or not" is left.
      const action = engine.decide(asked);
      if (action !== 'block' && (action === 'native' || call.method === 'GET' || call.method === 'HEAD')) return goNative();
      tell({ type: 'blocked', what: `${call.method} ${new URL(call.url).pathname}`, why: 'It may change data', missed: true });
      call.reply = { readyState: 4, response: new Response('{"data":null}'), bytes: new TextEncoder().encode('{"data":null}').buffer as ArrayBuffer, ended: true };
      return;
    }
    if (!wait) { const action = engine.decide(asked); if (action === 'native') return goNative(); }
    const reply: Reply = { readyState: 1, response: null, bytes: new ArrayBuffer(0), ended: false, asked, start: performance.now() };
    call.reply = reply;
    void (async () => {
      await wait;
      if (reply.ended) return;
      const action = engine.decide(asked);
      if (action === 'native') { call.reply = null; goNative(); return; }
      await emulate(this, reply, () => engine.answer(action, asked, ask));
    })();
  };
  X.abort = function (this: XMLHttpRequest) { const r = replyOf(this); if (!r) return nat.abort.call(this); if (!r.ended) end(this, r, 'abort'); r.readyState = 0; };
  X.getResponseHeader = function (this: XMLHttpRequest, name: string) { const r = replyOf(this); return r ? r.response?.headers.get(name) ?? null : nat.getResponseHeader.call(this, name); };
  X.getAllResponseHeaders = function (this: XMLHttpRequest) { const r = replyOf(this); return r ? [...(r.response?.headers ?? [])].map(([k, v]) => `${k}: ${v}\r\n`).join('') : nat.getAllResponseHeaders.call(this); };
  const property = (name: string, ours: (r: Reply, x: XMLHttpRequest) => unknown) => {
    const d = Object.getOwnPropertyDescriptor(X, name)!;
    Object.defineProperty(X, name, { ...d, get(this: XMLHttpRequest) { const r = replyOf(this); return r ? ours(r, this) : d.get!.call(this); } });
  };
  property('readyState', (r) => r.readyState);
  property('status', (r) => r.response?.status ?? 0);
  property('statusText', (r) => r.response?.statusText ?? '');
  property('responseURL', (r) => r.response?.url ?? '');
  property('responseText', (r) => text(r));
  property('responseXML', (r) => (r.ended ? new w.DOMParser().parseFromString(text(r), 'text/xml') : null));
  property('response', (r, x) => {
    if (x.responseType === '' || x.responseType === 'text') return text(r);
    if (!r.ended || !r.response) return null;
    if (x.responseType === 'json') { try { return JSON.parse(text(r)); } catch { return null; } }
    if (x.responseType === 'arraybuffer') return r.bytes;
    if (x.responseType === 'blob') return new Blob([r.bytes], { type: r.response.headers.get('content-type') ?? '' });
    return new w.DOMParser().parseFromString(text(r), 'text/html');
  });

  // ---------------------------------------------------------------- beacons
  const beacon = w.navigator.sendBeacon;
  w.Navigator.prototype.sendBeacon = function (url: string, data?: BodyInit) {
    if (!engine.blocksWrites && !isLogout(absolute(url))) return beacon.call(w.navigator, url, data);
    blocked(`POST ${new URL(absolute(url)).pathname}`, 'It may change data');
    return true;
  };

  // ---------------------------------------------------------------- live connections
  const isDev = (url: string, protocols?: string | string[]) => { const u = new URL(url, w.location.href.replace(/^http/, 'ws')); return u.hostname === w.location.hostname && ([protocols ?? []].flat().some((p) => p.startsWith('vite-')) || (u.port === w.location.port && DEV_PATH.test(u.pathname))); };
  const quietStub = (names: Record<string, unknown>) => Object.assign(new w.EventTarget(), names);
  const devSockets = new WeakSet<WebSocket>();
  const NativeSocket = w.WebSocket;
  w.WebSocket = new Proxy(NativeSocket, { construct(target, [url, protocols]: [string, string | string[] | undefined], self) {
    const dev = isDev(url, protocols);
    if (simulated && !dev) {
      blocked(`Live connection ${new URL(url, w.location.href).pathname}`, 'Live connections are not simulated');
      return quietStub({ url, readyState: 0, bufferedAmount: 0, extensions: '', protocol: '', binaryType: 'blob', send() {}, close() {} });
    }
    const socket = Reflect.construct(target, protocols === undefined ? [url] : [url, protocols], self);
    if (dev) devSockets.add(socket);
    return socket;
  } });
  const socketSend = NativeSocket.prototype.send;
  NativeSocket.prototype.send = function (this: WebSocket, data: any) {
    if (engine.blocksWrites && !devSockets.has(this)) { blocked(`Live message ${new URL(this.url).pathname}`, 'It may change data'); return; }
    return socketSend.call(this, data);
  };
  if (simulated) w.EventSource = new Proxy(w.EventSource, { construct(target, [url, options]: [string, EventSourceInit | undefined], self) {
    if (isDev(absolute(url))) return Reflect.construct(target, [url, options], self);
    blocked(`Live connection ${new URL(absolute(url)).pathname}`, 'Live connections are not simulated');
    return quietStub({ url: absolute(url), readyState: 0, withCredentials: false, close() {} });
  } });

  // ---------------------------------------------------------------- workers: they could write to the real storage
  // Original needs its workers while it loads. After that they stop, because this script cannot reach into them.
  const worker = (kind: 'Worker' | 'SharedWorker') => new Proxy(w[kind], { construct(target, args: unknown[], self) {
    if (!simulated && !engine.blocksWrites) {
      const started = Reflect.construct(target, args, self);
      const stopped = () => blocked(A_WORKER, 'Workers stop once the page has loaded');
      if (kind === 'SharedWorker') { tell({ type: 'worker' }); engine.whenPrivate(() => { (started as SharedWorker).port.close(); stopped(); }); }
      else {
        // Many apps stop a worker themselves when its job is done. Then there is nothing to say.
        const end = () => target.prototype.terminate.call(started);
        let isDone = false;
        started.terminate = () => { isDone = true; end(); };
        engine.whenPrivate(() => { if (!isDone) { end(); stopped(); } });
      }
      return started;
    }
    blocked(A_WORKER, 'Workers are not started here');
    return quietStub({ postMessage() {}, terminate() {}, port: quietStub({ postMessage() {}, start() {}, close() {} }) });
  } });
  if (w.Worker) w.Worker = worker('Worker');
  if (w.SharedWorker) w.SharedWorker = worker('SharedWorker');
  const services = w.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (services && w.ServiceWorkerContainer) {
    if (services.controller) tell({ type: 'worker' });
    const register = w.ServiceWorkerContainer.prototype.register;
    w.ServiceWorkerContainer.prototype.register = async function (...args: unknown[]) {
      if (!simulated && !engine.blocksWrites) { tell({ type: 'worker' }); return register.apply(this, args); }
      const there = await services.getRegistration();
      if (there) return there;
      throw new w.DOMException('Service workers are not installed on the PageStates board', 'NotSupportedError');
    };
    for (const name of ['unregister', 'update']) {
      const n = w.ServiceWorkerRegistration.prototype[name];
      w.ServiceWorkerRegistration.prototype[name] = async function () { return simulated || engine.blocksWrites ? (name === 'unregister' ? false : this) : n.call(this); };
    }
  }

  // ---------------------------------------------------------------- new tabs: the sandbox stops them, this only says so
  const newTab = () => blocked('New tab', 'A new tab would be your real app');
  w.open = () => { newTab(); return null; };
  w.addEventListener('click', (e: MouseEvent) => {
    const link = (e.composedPath()[0] as Element | undefined)?.closest?.('a[href], area[href]') as HTMLAnchorElement | null | undefined;
    if (link && !e.defaultPrevented && (e.ctrlKey || e.metaKey || e.shiftKey || /^_blank$/i.test(link.target))) newTab();
  });

  // ---------------------------------------------------------------- forms, links and scripts that leave the page
  w.navigation?.addEventListener('navigate', (e: any) => {
    const logout = isLogout(e.destination.url);
    if (!(logout || (e.formData && engine.blocksWrites)) || !e.cancelable) return;
    e.preventDefault();
    blocked(`${e.formData ? 'POST' : 'GET'} ${new URL(e.destination.url).pathname}`, logout ? 'It logs out' : 'It may change data');
  });
}
