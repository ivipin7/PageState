// Runs one board, in the order that keeps the user's data safe. That order must never change.
import type { Recorded } from '../core/match.ts';
import { STATES, type State } from '../core/states.ts';
import { TAG, writeName, type FromBoard, type FromView } from '../page/link.ts';
import type { Login, LoginAfterLoad } from '../page/prepare.ts';
import { areOn, turnOff, turnOffAll, turnOn } from '../rules.ts';
import { addScripts } from '../scripts.ts';
import { readMessage } from './messages.ts';

export interface View { state: State; frame: HTMLIFrameElement; ready: boolean; quiet: boolean; blocked: { what: string; why: string }[]; changed: Map<string, string[]> }
export type Phase = 'starting' | 'loading' | 'protecting' | 'simulating' | 'done' | 'stopped';

const MAX_RECORDING = 50 * 1024 * 1024;
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class Session {
  readonly code = crypto.randomUUID().slice(0, 13).replace('-', '');
  readonly views = new Map<State, View>();
  readonly answers: Recorded[] = [];
  phase: Phase = 'starting';
  problem = '';
  usesWorker = false;
  choices: Record<string, boolean> = {};
  skip: string[] = [];
  private size = 0;
  private boardTab = 0;
  private safety: number[] = [];
  private login: Login = { session: [], cookie: '' };
  private waiting: { state: State; type: FromView['type']; done: (m: FromView) => void }[] = [];
  private readonly site: URL;

  constructor(readonly address: string, readonly userTab: number | null, private place: (view: View) => void, private changedNow: () => void) {
    this.site = new URL(address);
    window.addEventListener('message', (e) => this.hear(e));
  }

  async start(): Promise<void> {
    try {
      this.boardTab = (await chrome.tabs.getCurrent())!.id!;
      await turnOffAll(this.boardTab);
      await addScripts();
      // 1. Logging out is blocked, and pages may be shown here.
      await turnOn(['logout', 'show'], this.boardTab, this.site.hostname);
      await this.copyLogin();
      if (this.usesWorker) await turnOn(['worker-logout'], this.boardTab, this.site.hostname);
      await this.load();
    } catch (e) { this.stop(e instanceof Error ? e.message : String(e)); }
  }

  async reloadAll(): Promise<void> {
    if (this.phase !== 'done' && this.phase !== 'stopped') return;
    // The reverse first: no view may be left when the save rule goes off.
    for (const v of this.views.values()) v.frame.remove();
    this.views.clear(); this.answers.length = 0; this.size = 0; this.problem = '';
    try { await turnOff(this.safety); this.safety = []; await this.copyLogin(); await this.load(); } catch (e) { this.stop(e instanceof Error ? e.message : String(e)); }
  }

  letItFinish() { this.send('slow', { type: 'release' }); }

  private async load(): Promise<void> {
    // 2. Original loads like a normal refresh. It cannot be clicked yet.
    this.go('loading');
    const ready = this.next('original', 'ready', 10_000), quiet = this.next('original', 'quiet', 10_000);
    const original = this.create('original');
    original.frame.inert = true;
    if (!(await ready)) return this.stop(`${this.site.host} did not answer. Is your app running?`);
    await quiet;
    // 3. New writes wait, and Original gets private storage.
    this.go('protecting');
    const held = this.next('original', 'held', 15_000);
    this.send('original', { type: 'hold' });
    if (!(await held)) return this.stop('Your page did not answer in time, so PageStates stopped before simulating anything.');
    await this.giveLoginBack();
    // 4. Saving is blocked, and the browser has confirmed it.
    try { this.safety = await turnOn(this.usesWorker ? ['save', 'worker-save'] : ['save'], this.boardTab, this.site.hostname); } catch { return this.stop('Saving could not be blocked, so PageStates stopped.'); }
    // 5. Original can be clicked.
    this.send('original', { type: 'clickable' });
    original.frame.inert = false;
    // 6. Only now the simulated views, three at a time.
    this.go('simulating');
    const queue = STATES.filter((s) => s !== 'original');
    await Promise.all([1, 2, 3].map(async () => {
      for (let state = queue.shift(); state; state = queue.shift()) {
        if (this.phase !== 'simulating') return;
        if (!(await areOn(this.safety))) return this.stop('Saving could not be blocked, so PageStates stopped.');
        const loaded = this.next(state, 'quiet', 6_000);
        this.create(state);
        await loaded;
      }
    }));
    if (this.phase === 'simulating') this.go('done');
  }

  private create(state: State): View {
    if (state !== 'original' && !this.safety.length) throw new Error('No simulated view without the save rule');
    const frame = document.createElement('iframe');
    frame.name = writeName({ state, code: this.code, isPrivate: false });
    frame.title = state;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    frame.src = this.address;
    const view: View = { state, frame, ready: false, quiet: false, blocked: [], changed: new Map() };
    this.views.set(state, view);
    this.place(view);
    return view;
  }

  // ---------------------------------------------------------------- messages
  private hear(e: MessageEvent) {
    const view = [...this.views.values()].find((v) => v.frame.contentWindow === e.source);
    const m = view && e.origin === this.site.origin ? readMessage(e.data, this.code, view.state) : null;
    if (!view || !m) return;
    if (m.type === 'ready') { view.ready = true; view.quiet = false; view.blocked = []; view.changed.clear(); if (view.state !== 'original' || this.safety.length) this.send(view.state, { type: 'recording', answers: this.answers, choices: this.choices, skip: this.skip }); }
    else if (m.type === 'quiet') view.quiet = true;
    else if (m.type === 'worker') void this.sawWorker();
    else if (m.type === 'blocked') view.blocked.push({ what: m.what, why: m.why });
    else if (m.type === 'changed') view.changed.set(m.request, m.fields);
    else if (m.type === 'recorded') this.keep(m.answer, view.state);
    for (const w of [...this.waiting]) if (w.state === view.state && w.type === m.type) { this.waiting.splice(this.waiting.indexOf(w), 1); w.done(m); }
    this.changedNow();
  }
  private keep(answer: Recorded, from: State) {
    this.size += answer.text?.length ?? 0;
    const kept = this.size > MAX_RECORDING ? { ...answer, text: null, tooLarge: true } : answer;
    this.answers.push(kept);
    for (const v of this.views.values()) if (v.state !== from && v.ready) this.send(v.state, { type: 'more', answer: kept });
  }
  private async sawWorker() {
    if (this.usesWorker) return;
    this.usesWorker = true;
    // Seen while loading, or after a code change: the rules have to follow at once.
    try { await turnOn(['worker-logout'], this.boardTab, this.site.hostname); if (this.safety.length) this.safety.push(...(await turnOn(['worker-save'], this.boardTab, this.site.hostname))); } catch { this.stop('Saving could not be blocked, so PageStates stopped.'); }
  }
  private send(state: State, m: FromBoard) { this.views.get(state)?.frame.contentWindow?.postMessage({ code: this.code, ...m }, this.site.origin); }
  private next(state: State, type: FromView['type'], ms: number): Promise<FromView | null> {
    return Promise.race([new Promise<FromView>((done) => this.waiting.push({ state, type, done })), wait(ms).then(() => null)]);
  }
  private go(phase: Phase) { this.phase = phase; this.changedNow(); }
  private stop(problem: string) {
    for (const v of this.views.values()) if (v.state !== 'original' || !this.safety.length) v.frame.remove();
    this.problem = problem; this.go('stopped');
  }

  // ---------------------------------------------------------------- logins, through the extension's own channel only
  private async copyLogin(): Promise<void> {
    if (this.userTab === null) return;
    const read = await chrome.scripting.executeScript({ target: { tabId: this.userTab }, func: async () => ({ origin: location.origin, session: Object.entries(sessionStorage), cookie: document.cookie, worker: ((await navigator.serviceWorker?.getRegistrations().catch(() => [])) ?? []).length > 0 }) }).catch(() => []);
    const login = read[0]?.result;
    if (!login || login.origin !== this.site.origin) return;
    this.login = { session: login.session as [string, string][], cookie: login.cookie };
    this.usesWorker = login.worker;
    const frame = document.createElement('iframe');
    frame.name = `${TAG}:prepare:${this.code}`;
    frame.setAttribute('sandbox', 'allow-same-origin'); // no scripts, so the app does not run
    frame.hidden = true;
    const ready = new Promise<void>((ok) => {
      const hear = (m: any, sender: chrome.runtime.MessageSender, reply: (x: unknown) => void) => {
        if (sender.tab?.id !== this.boardTab) return;
        if (m.needLogin === this.code) reply(this.login);
        if (m.loginReady === this.code) { chrome.runtime.onMessage.removeListener(hear); reply(true); ok(); }
      };
      chrome.runtime.onMessage.addListener(hear);
    });
    frame.src = this.address;
    document.body.append(frame);
    await Promise.race([ready, wait(5_000)]);
    frame.remove();
  }
  /** A login that was renewed while Original loaded goes back to the user's tab, or that tab would be signed out later. */
  private async giveLoginBack(): Promise<void> {
    if (this.userTab === null) return;
    const now: LoginAfterLoad | undefined = await Promise.race([chrome.tabs.sendMessage(this.boardTab, { readLogin: this.code }).catch(() => undefined), wait(2_000).then(() => undefined)]);
    if (!now) return;
    const old = new Map(this.login.session);
    const renewed = now.session.filter(([k, v]) => old.has(k) && old.get(k) !== v).map(([k, v]): [string, string, string] => [k, old.get(k)!, v]);
    if (!renewed.length && !now.cookieWrites.length) return;
    await chrome.scripting.executeScript({ target: { tabId: this.userTab }, args: [this.site.origin, renewed, now.cookieWrites], func: (origin: string, session: [string, string, string][], cookies: string[]) => {
      if (location.origin !== origin) return;
      for (const [key, before, after] of session) if (sessionStorage.getItem(key) === before) sessionStorage.setItem(key, after);
      for (const cookie of cookies) document.cookie = cookie;
    } }).catch(() => {});
  }
}
