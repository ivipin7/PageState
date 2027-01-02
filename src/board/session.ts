// Runs one board, in the order that keeps the user's data safe. That order must never change.
import type { Recorded } from '../core/match.ts';
import { STATES, type State } from '../core/states.ts';
import { isCloser, isElsewhere, isSame, isThere, likeness } from '../core/place.ts';
import { COMPARED, findWarnings, isStillTrying, type Looks, type PageError, type Seen, type Warning } from '../core/warnings.ts';
import { TAG, writeName, type FromBoard, type FromView } from '../page/link.ts';
import type { Login, LoginAfterLoad } from '../page/prepare.ts';
import { placeKey, type Step, type Where } from '../page/steps.ts';
import type { Tab } from '../page/trail.ts';
import { noteCopies } from '../copies.ts';
import { areOn, turnOff, turnOffAll, turnOn } from '../rules.ts';
import { addScripts } from '../scripts.ts';
import { askedForMore, findTexts } from './found.ts';
import { readMessage, readSteps } from './messages.ts';

export interface View {
  state: State;
  frame: HTMLIFrameElement;
  /** The page script answered, with the right state. Until then the page is not shown. */
  ready: boolean;
  quiet: boolean;
  /** The page went somewhere the page script cannot follow, or never loaded. */
  gone: boolean;
  /** The slow view received its data. */
  released: boolean;
  /** `onTheWay`: while the clicks were repeated. */
  blocked: { what: string; why: string; missed: boolean; early: boolean; byUser: boolean; onTheWay?: boolean }[];
  changed: Map<string, string[]>;
  /** What a person can see, or null until the page is quiet. */
  seen: Seen | null;
  /** Slow: what it showed while it waited, kept when the app stopped waiting. Until then it is the same as `seen`. */
  waited: Seen | null;
  errors: PageError[];
  /** The user clicked or typed in this view. */
  touched: boolean;
  /** When each request failed in Server error. An app may try again a few times. */
  tries: Map<string, number[]>;
  readyAt: number;
  /** Since when it loads without being quiet once, and how many pages it loaded in that time. */
  loadingSince: number;
  pages: number;
  /** The page said something since it loaded, so it belongs to the app. */
  answers: boolean;
  /** This page crashed since it loaded. */
  crashed: boolean;
  /** Which section `seen` belongs to. */
  at: string;
  /** Where the view is now, and where it was when it had loaded. */
  where: Where | null;
  home: Where | null;
  /** The button that was not there when this view had to go to the place of the board. */
  lost: string | null;
  /** What was said in comparison with the other views, while all of them showed the same section. */
  compared: Warning[];
  /** What the page before this one showed. It counts until this one is quiet too, so a reload does not take the result away. */
  last: (Facts & { until: number }) | null;
}
/** What a view showed by itself, and what happened in it. */
export type Facts = Pick<View, 'seen' | 'waited' | 'errors' | 'changed' | 'blocked' | 'at'>;
export type Phase = 'starting' | 'loading' | 'protecting' | 'going' | 'simulating' | 'done' | 'stopped';
/** What the board is about: an address, and the clicks that lead from there to a section without an address of its own. */
export interface Place { address: string; steps: Step[] }
/** `skip` are the fields that Missing data leaves alone, and `keepShort` the ones that Long text leaves alone. */
export interface Choices { requests: Record<string, boolean>; skip: string[]; keepShort: string[] }
export type FieldState = 'missing' | 'long';
export const skippedIn = (choices: Choices, state: State): string[] => (state === 'missing' ? choices.skip : state === 'long' ? choices.keepShort : []);
export interface Options {
  address: string;
  userTab: number | null;
  /** After a freeze: load the views one at a time, and leave out the one that froze. */
  oneByOne?: boolean;
  without?: State[];
}

const MAX_RECORDING = 50 * 1024 * 1024;
const FROZEN_AFTER = 5_000;
const LONGEST_WALK = 10_000, MOST_PAGES = 3;
const LONGEST_LOAD = 60_000; // some development servers build a page only when it is asked for
const PATIENCE = 15_000; // for an app that tries a failed request, or loads itself, again and again
const START = placeKey([]);
const SIMULATED = STATES.filter((s) => s !== 'original');
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const isCrash = (w: Warning) => w.kind === 'crashed' || w.kind === 'replaced';
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class Session {
  readonly code = crypto.randomUUID().slice(0, 13).replace('-', '');
  readonly views = new Map<State, View>();
  readonly answers: Recorded[] = [];
  readonly site: URL;
  phase: Phase = 'starting';
  problem = '';
  usesWorker = false;
  choices: Choices = { requests: {}, skip: [], keepShort: [] };
  /** The view that is open at full size. */
  open: State | null = null;
  /** The views stopped answering. They share one process, so one endless loop stops all of them. */
  frozen = false;
  /** The view that was loading when everything stopped. Only known when they load one at a time. */
  suspect: State | null = null;
  readonly without: State[];
  /** What stands out in each view. */
  warnings = new Map<State, Warning[]>();
  /** The server no longer accepts the login that this board uses. */
  loginRanOut = false;
  /** The app needs more than a few seconds to answer. */
  takesLong = false;
  place: Place;
  /** The user's tab shows something that the board could not open. */
  isElsewhere = false;
  /** What the tab showed, until its place is found. */
  private tab: Tab | null = null;
  /** The same, for as long as the board is about the place of the tab. */
  private wanted: Tab | null = null;
  private tabKey: string | null = null;
  /** What Original showed in each section, and what it shows now. */
  private normal = new Map<string, Seen>();
  private newest: Seen | null = null;
  private size = 0;
  private boardTab = 0;
  private safety: number[] = [];
  private login: Login = { session: [], cookie: '' };
  private waiting: { state: State; type: FromView['type']; done: (m: FromView | null) => void }[] = [];
  private queue: State[] = [];
  private workers = 0;
  private lastSeen = new Map<State, number>();
  private lastLook = performance.now();

  constructor(readonly options: Options, private put: (view: View) => void, private changedNow: () => void) {
    this.site = new URL(options.address);
    this.place = { address: options.address, steps: [] };
    this.without = options.without ?? [];
    window.addEventListener('message', (e) => this.hear(e));
    setInterval(() => { this.lookForFreeze(); this.lookForTries(); }, 1000);
  }

  get canReload() { return this.phase === 'done' || this.phase === 'stopped'; }
  get isProtected() { return this.safety.length > 0; }

  async start(): Promise<void> {
    const patience = this.sayWhenItTakesLong();
    try {
      this.boardTab = (await chrome.tabs.getCurrent())!.id!;
      await turnOffAll(this.boardTab);
      await this.readChoices();
      // 1. Logging out is blocked, and pages may be shown here. The scripts come second, so that
      // an older board that is closing right now does not remove them again.
      await turnOn(['logout', 'show'], this.boardTab, this.site.hostname);
      await addScripts();
      await this.copyLogin();
      if (this.usesWorker) await turnOn(['worker-logout'], this.boardTab, this.site.hostname);
      await this.readTab();
      await this.load();
    } catch (e) { this.stop(words(e)); } finally { clearTimeout(patience); }
  }

  async reloadAll(): Promise<void> {
    if (!this.canReload) return;
    // The reverse first: no view may be left when the save rule goes off.
    for (const v of this.views.values()) v.frame.remove();
    this.views.clear(); this.warnings.clear(); this.answers.length = 0; this.size = 0; this.problem = ''; this.loginRanOut = false; this.takesLong = false;
    this.go('starting'); // so that it cannot be started twice
    const patience = this.sayWhenItTakesLong();
    try { await turnOff(this.safety); this.safety = []; await this.copyLogin(); await this.readTab(); await this.load(); } catch (e) { this.stop(words(e)); } finally { clearTimeout(patience); }
  }

  private sayWhenItTakesLong() { return setTimeout(() => { this.takesLong = true; this.changedNow(); }, 8_000); }

  /** Loads one view again. The other views and the recording stay. */
  reload(state: State) {
    if (!this.isProtected) return;
    if (state === 'original') this.create('original');
    else void this.simulate([state]);
  }
  /** Opens one view at full size, or goes back to all six. */
  show(state: State | null) { this.open = state; this.allowUse(); this.changedNow(); }
  /** Loads a view that was left out after a freeze. */
  bringBack(state: State) { this.without.splice(this.without.indexOf(state), 1); this.reload(state); }
  letItFinish() {
    const slow = this.views.get('slow');
    if (!slow) return;
    slow.released = true; this.send('slow', { type: 'release' }); this.changedNow();
  }
  reopen() {
    const without = [...new Set([...this.without, ...(this.suspect && this.suspect !== 'original' ? [this.suspect] : [])])];
    void chrome.runtime.sendMessage({ reopen: String(new URLSearchParams({ url: this.place.address, tab: String(this.options.userTab ?? ''), one: '1', without: without.join(',') })) });
  }

  // ---------------------------------------------------------------- what the user chose, remembered for each site
  private get key() { return `choices ${this.site.origin}`; }
  private async readChoices() {
    const kept = (await chrome.storage.local.get(this.key))[this.key] as Partial<Choices> | undefined;
    this.choices = { requests: { ...kept?.requests }, skip: [...(kept?.skip ?? [])], keepShort: [...(kept?.keepShort ?? [])] };
  }
  private keepChoices() { void chrome.storage.local.set({ [this.key]: this.choices }); this.changedNow(); }
  chooseRequest(name: string, on: boolean) { this.choices.requests[name] = on; this.keepChoices(); this.again(SIMULATED); }
  chooseField(state: FieldState, field: string, on: boolean) {
    const others = skippedIn(this.choices, state).filter((f) => f !== field);
    this.choices[state === 'missing' ? 'skip' : 'keepShort'] = on ? others : [...others, field];
    this.keepChoices(); this.again([state]);
  }
  private dirty = new Set<State>();
  private timer = 0;
  /** Several clicks after each other load the views only once. */
  private again(states: readonly State[]) {
    if (!this.isProtected) return;
    states.forEach((s) => this.dirty.add(s));
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { const now = [...this.dirty]; this.dirty.clear(); if (this.isProtected) void this.simulate(now); }, 500);
  }

  // ---------------------------------------------------------------- loading
  private async load(): Promise<void> {
    // 2. Original loads like a normal refresh. It cannot be clicked yet.
    this.go('loading');
    this.normal.clear(); this.newest = null;
    this.suspect = this.options.oneByOne ? 'original' : null;
    // An app that is not running is noticed at once, because the browser then shows its own error page.
    const ready = this.next('original', 'ready', LONGEST_LOAD), quiet = this.next('original', 'quiet', LONGEST_LOAD + 10_000);
    this.create('original');
    if (!(await ready)) return this.stop(`${this.site.host} did not answer. Is your app running?`);
    await Promise.race([quiet, wait(10_000)]); // counted from the moment the page arrived
    // 3. New writes wait, and Original gets private storage.
    this.go('protecting');
    await noteCopies(this.site.origin); // before the first copy is made
    const held = this.next('original', 'held', 15_000);
    this.send('original', { type: 'hold' });
    if (!(await held)) return this.stop('Your page did not answer in time, so PageStates stopped before simulating anything.');
    await this.giveLoginBack();
    // 4. Saving is blocked, and the browser has confirmed it.
    try { this.safety = await turnOn(this.usesWorker ? ['save', 'worker-save'] : ['save'], this.boardTab, this.site.hostname); } catch { return this.stop('Saving could not be blocked, so PageStates stopped.'); }
    // 5. Original can be clicked.
    this.send('original', { type: 'clickable' });
    this.allowUse();
    // 6. Only now the clicks are repeated, and Original shows what the user's tab shows.
    if (this.tab) { await this.findPlace(this.tab); this.tab = null; } else await this.walk(this.place.steps, null, null, 5_000);
    // 7. Then the simulated views, three at a time.
    if (this.phase !== 'stopped') await this.simulate(SIMULATED);
  }

  // ---------------------------------------------------------------- the same section as in the user's tab
  /** What the tab shows now, and the clicks that led there. */
  private async askTab(): Promise<Tab | null> {
    if (this.options.userTab === null) return null;
    const target = { tabId: this.options.userTab };
    const ask = () => (globalThis as { pagestatesTab?: () => Tab }).pagestatesTab?.();
    await chrome.scripting.executeScript({ target, files: ['trail.js'] }).catch(() => {}); // it may be older than the user's yes
    const [read] = await chrome.scripting.executeScript({ target, func: ask }).catch(() => []);
    const tab = read?.result as Tab | undefined, steps = readSteps(tab?.steps);
    // A tab that was open during an update still has the script of the older version, which may say less.
    return tab && steps && new URL(tab.address).origin === this.site.origin ? { ...tab, titles: tab.titles ?? [], chosen: tab.chosen ?? [], steps } : null;
  }
  private async readTab(): Promise<void> {
    const tab = await this.askTab();
    if (!tab) return;
    // After "Bring the other views here", the board stays there until the user goes somewhere else in the tab.
    const key = JSON.stringify([tab.address, tab.steps]);
    if (key === this.tabKey) { if (this.wanted) this.wanted = tab; return; }
    this.tabKey = key; this.tab = this.wanted = tab;
    this.place = { address: tab.address, steps: [] };
  }

  /** Repeats these clicks in Original. Says how much it is then like the tab, or null if a button was not there. `before` is how much it was. */
  private async walk(steps: Step[], tab: Tab | null = null, before: number | null = null, patience = 1_500): Promise<number | null> {
    if (!steps.length) return null;
    const view = this.views.get('original');
    if (view) view.quiet = false;
    const arrived = this.next('original', 'arrived', LONGEST_WALK), quiet = this.next('original', 'quiet', LONGEST_WALK);
    this.send('original', { type: 'go', steps, patience });
    const m = await arrived;
    if (m?.type !== 'arrived' || m.missing !== null) return null;
    const like = tab ? likeness(tab, m.seen) : 1;
    if (!tab || before === null || isThere(like, before)) return like;
    // Some sections load their code first.
    await quiet;
    return this.newest ? likeness(tab, this.newest) : 0;
  }
  /**
   * Finds the clicks that make Original show what the user's tab shows. Not every click led somewhere: some opened a menu
   * and closed it again. So only what brings Original closer to the tab is repeated in the other views.
   */
  private async findPlace(tab: Tab): Promise<void> {
    const { steps } = tab;
    if (!this.newest) await this.next('original', 'quiet', 3_000);
    if (!steps.length || (this.newest && isSame(tab, this.newest))) return;
    this.go('going');
    // In most apps the menu is always there, and the last click is enough.
    const start = this.newest ? likeness(tab, this.newest) : 0, last = steps.slice(-1), after = (await this.walk(last, tab, start)) ?? 0;
    if (isCloser(after, start) && (steps.length === 1 || isThere(after, start))) { this.place.steps = last; return; }
    const pressed: Step[] = [];
    let best = start, good = 0;
    if (steps.length > 1) {
      await this.loadOriginalAgain();
      for (const step of steps) {
        if (this.phase !== 'going') return;
        const now = await this.walk([step], tab, step === last[0] ? best : null);
        if (now === null) continue; // such as "Menu", which is only there in a narrow window
        pressed.push(step);
        if (isCloser(now, best)) { best = now; good = pressed.length; }
      }
    }
    const isLastEnough = isCloser(after, start) && after >= best;
    this.place.steps = isLastEnough ? last : pressed.slice(0, good);
    // It went too far, or nowhere.
    if (isLastEnough || good < pressed.length || !good) await this.loadOriginalAgain();
  }
  /** Says so when the tab shows another section. It is asked once more, because it may have been loading at the start. */
  private async compareWithTab(): Promise<void> {
    const seen = this.views.get('original')?.seen, { wanted } = this;
    const differs = !!seen && !!wanted && isElsewhere(wanted, seen), now = differs ? await this.askTab() : null;
    if (this.wanted !== wanted) return;
    const isOnlyLate = !!now && now.address === wanted!.address && JSON.stringify(now.steps) === JSON.stringify(wanted!.steps) && !isElsewhere(now, seen!);
    this.isElsewhere = differs && !isOnlyLate;
  }
  private async loadOriginalAgain() {
    const quiet = this.next('original', 'quiet', LONGEST_LOAD);
    this.create('original');
    await quiet;
  }

  /** The user went somewhere in this view, and the others can follow. */
  canBring(state: State): boolean {
    const view = this.views.get(state);
    if (!this.canReload || !this.isProtected || !view?.ready || view.gone || !view.touched || !view.where || !view.home) return false;
    return view.where.address !== view.home.address || JSON.stringify(view.where.steps) !== JSON.stringify(view.home.steps);
  }
  /** Loads the other views where this one is now. */
  async bring(from: State): Promise<void> {
    const view = this.views.get(from);
    if (!view?.where || !this.canBring(from)) return;
    this.place = { address: view.where.address, steps: view.where.steps };
    this.wanted = null; this.isElsewhere = false; this.normal.clear();
    view.touched = false; view.lost = null; view.home = view.where;
    this.send(from, { type: 'here', steps: this.place.steps });
    this.go('going');
    // Original first: the others work with the answers that it gets there.
    if (from !== 'original') await this.loadOriginalAgain();
    if (this.phase === 'going') await this.simulate(SIMULATED.filter((s) => s !== from));
  }

  /** Loads simulated views, a few at a time. Loading them all at once is too much for many development servers. */
  private async simulate(states: readonly State[]): Promise<void> {
    for (const state of states) {
      if (this.without.includes(state)) continue;
      this.views.get(state)?.frame.remove(); this.views.delete(state);
      if (!this.queue.includes(state)) this.queue.push(state);
    }
    this.queue.sort((a, b) => STATES.indexOf(a) - STATES.indexOf(b));
    this.go('simulating');
    const work = async () => {
      for (let state = this.queue.shift(); state; state = this.queue.shift()) {
        while (this.frozen) await wait(500);
        if (!this.isProtected || !(await areOn(this.safety))) return this.stop('Saving could not be blocked, so PageStates stopped.');
        if (this.options.oneByOne) this.suspect = state;
        const loaded = this.next(state, 'quiet', 6_000 + this.place.steps.length * 2_000);
        this.create(state);
        await loaded;
      }
    };
    const started: Promise<void>[] = [];
    while (this.workers < (this.options.oneByOne ? 1 : 3) && this.queue.length) { this.workers++; started.push(work().finally(() => { this.workers--; })); }
    await Promise.all(started);
    const isDone = () => this.phase === 'simulating' && !this.workers && !this.queue.length;
    if (isDone()) await this.compareWithTab();
    if (isDone()) this.go('done');
  }

  private create(state: State): View {
    if (state !== 'original' && !this.isProtected) throw new Error('No simulated view without the save rule');
    this.views.get(state)?.frame.remove();
    const frame = document.createElement('iframe');
    frame.name = writeName({ state, code: this.code, isPrivate: state === 'original' && this.isProtected });
    frame.title = state;
    frame.inert = true;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    frame.src = this.place.address;
    const view: View = { state, frame, ready: false, quiet: false, gone: false, released: false, blocked: [], changed: new Map(), seen: null, waited: null, errors: [], touched: false, tries: new Map(), readyAt: 0, loadingSince: performance.now(), pages: 0, answers: false, crashed: false, at: START, where: null, home: null, lost: null, compared: [], last: null };
    // How often a page had said "ready" when the page before this one was there, and when the newest one loaded.
    let before = 0, atLoad = 0, loads = 0, isChecking = false;
    frame.addEventListener('load', async () => {
      const load = ++loads, times = () => this.timesReady.get(view) ?? 0;
      // Two pages in one second, for example after saving twice: the check of the first one is not done yet.
      if (isChecking) before = atLoad;
      isChecking = true; atLoad = times(); view.answers = false;
      this.send(state, { type: 'there' });
      // A page that the page script can reach has answered by then. If it is too busy for that, it has said "ready". Another website never does.
      await wait(1_000);
      if (load !== loads) return;
      isChecking = false;
      if (this.views.get(state) !== view || this.frozen) return;
      view.gone = !view.answers && times() === before; before = times();
      if (view.gone) this.waiting = this.waiting.filter((w) => w.state !== state || (w.done(null), false));
      this.judge(); this.changedNow();
    });
    this.views.set(state, view);
    this.lastSeen.delete(state); this.warnings.delete(state);
    this.put(view);
    this.allowUse();
    return view;
  }
  private timesReady = new WeakMap<View, number>();
  /** Only the view at full size can be used, and Original only when its saving is blocked. */
  private allowUse() { for (const v of this.views.values()) { const locked = !(v.state === this.open && this.isProtected); if (v.frame.inert !== locked) v.frame.inert = locked; } }

  // ---------------------------------------------------------------- freezes
  private lookForFreeze() {
    const now = performance.now();
    // The browser slows down hidden tabs, and a sleeping computer stops everything. Start counting again.
    if (document.hidden || now - this.lastLook > 3_000) for (const s of this.lastSeen.keys()) this.lastSeen.set(s, now);
    this.lastLook = now;
    const frozen = this.phase !== 'stopped' && this.areSilent(now);
    if (frozen !== this.frozen) { this.frozen = frozen; this.changedNow(); }
  }

  /** One silent view may just be loading another page. When all of them are silent, something is stuck. */
  private areSilent(now: number) {
    const seen = [...this.lastSeen].filter(([s]) => this.views.get(s)?.gone === false);
    return seen.length > 0 && seen.every(([, at]) => now - at > FROZEN_AFTER);
  }

  // ---------------------------------------------------------------- what stands out
  private triesAgain(view: View): boolean {
    const now = performance.now();
    return view.state === 'error' && view.ready && !view.gone && now - view.readyAt < PATIENCE && [...view.tries.values()].some((t) => isStillTrying(t, now));
  }
  /** The page loaded again, and the new one is not quiet yet. Until then, or for a while at most, the last result stays. */
  isReloading(v: View): boolean { return !!v.last && !v.gone && !v.quiet && performance.now() < v.last.until; }
  /** What counts for a view now. Original is what all others are compared with, so there the last result counts until a new one comes. */
  get facts(): Map<State, Facts> { return new Map([...this.views].map(([state, v]) => [state, v.last && (this.isReloading(v) || (state === 'original' && !v.quiet)) ? v.last : v])); }
  /** Server error, while the app is still trying its requests again. */
  isTrying(state: State): boolean { const view = this.views.get(state); return !!view && this.triesAgain(view) && !this.isReloading(view); }
  /** A slow app may still be loading a view when the board has started all of them. */
  get isLoading() { return [...this.views.values()].some((v) => v.state !== 'original' && !v.quiet && !v.gone && !this.isRestless(v) && !this.isReloading(v)); }
  /** The page loads itself again and again, or never finishes. The board does not wait for it, and can't judge it. */
  isRestless(v: View): boolean { return !v.quiet && !v.gone && performance.now() - v.loadingSince > (v.pages > 1 ? PATIENCE : LONGEST_LOAD); }
  /** Every view can be judged now. */
  get isSettled() { return this.phase === 'done' && !this.isLoading && !this.isTrying('error'); }
  private waitedFor = '';
  /** Some things change only because time passes. */
  private lookForTries() {
    const now = [this.isTrying('error'), ...[...this.views.values()].flatMap((v) => [this.isRestless(v), this.isReloading(v)])].join();
    if (now === this.waitedFor) return;
    this.waitedFor = now; this.judge(); this.changedNow();
  }
  private judge() {
    const looks: Looks = {}, { facts } = this;
    // A view that got no answer to something new may be broken because of PageStates, not because of the app.
    // So it gets no warning, and no other view is compared with it.
    for (const [state, v] of this.views) {
      const { seen, errors, changed } = facts.get(state)!;
      if (seen && (state === 'original' || (!v.gone && (v.quiet || this.isReloading(v)) && !this.isTrying(state)))) looks[state] = { seen, errors, changed: !askedForMore(facts, state).length && ([...changed.values()].some((fields) => fields.length) || (changed.size > 0 && (state === 'slow' || state === 'error'))) };
    }
    // Nothing to compare with, for example while Original is made again: what was said stays.
    if (!looks.original) return;
    // The others are compared with a page that waits, also when the app stopped waiting in Slow and shows something else now.
    const waited = facts.get('slow')?.waited, others: Looks = waited && looks.slow ? { ...looks, slow: { ...looks.slow, seen: waited } } : looks;
    for (const state of SIMULATED) {
      const view = this.views.get(state), isNow = !!view && !!looks[state] && !this.isReloading(view);
      // Only views that show the same section say something about each other.
      const at = facts.get(state)?.at ?? START, normal = this.normal.get(at);
      const group = Object.fromEntries(Object.entries(state === 'slow' ? looks : others).filter(([s]) => s === 'original' || facts.get(s as State)!.at === at)) as Looks;
      if (normal) group.original = { ...looks.original, seen: normal };
      const judge = () => findWarnings(state, group, () => findTexts(this.answers, this.choices, state), !normal);
      let found = judge();
      // The page came back after a crash, for example because the code was repaired. Its old errors say nothing now.
      if (isNow && view.crashed && !found.some(isCrash)) { view.errors.length = 0; found = judge(); }
      if (isNow) { view.crashed = found.some(isCrash); view.last = null; }
      // The user went somewhere else in this view. What was said about it before still holds.
      if (view && normal) view.compared = found.filter((w) => COMPARED.includes(w.kind));
      else if (view && !view.crashed) found = [...view.compared, ...found];
      if (found.length) this.warnings.set(state, found); else this.warnings.delete(state);
    }
  }
  /** Keeps what a page shows by itself. What the user did in a view must not look like a problem of the state. */
  private look(view: View, seen: Seen, isNewPage: boolean) {
    const isElsewhere = view.seen !== null && view.seen.path !== seen.path;
    if (isNewPage && !isElsewhere) view.touched = false; // loaded again, for example after a code change
    if (view.touched && isElsewhere) return;
    if (view.released) return; // Slow has its data now, and is no longer slow
    const at = view.where?.at ?? START;
    if (view.state === 'original') {
      if (view.touched && at === view.at) return;
      this.normal.set(at, seen);
      if (view.touched) return; // only another view that goes to the same section is compared with this
    }
    view.seen = seen; view.at = at;
  }

  // ---------------------------------------------------------------- messages
  private hear(e: MessageEvent) {
    const view = [...this.views.values()].find((v) => v.frame.contentWindow === e.source);
    const m = view && e.origin === this.site.origin ? readMessage(e.data, this.code, view.state) : null;
    if (!view || !m) return;
    this.lastSeen.set(view.state, performance.now());
    view.answers = true;
    if (m.type === 'alive' && !view.gone) return;
    view.gone = false;
    if (m.type === 'escape') { if (this.open === view.state) this.show(null); return; }
    if (m.type === 'ready') {
      this.timesReady.set(view, (this.timesReady.get(view) ?? 0) + 1);
      if (view.quiet && !this.triesAgain(view)) view.last = { seen: view.seen, waited: view.waited, errors: view.errors, changed: new Map(view.changed), blocked: view.blocked, at: view.at, until: performance.now() + PATIENCE };
      if (view.quiet) { view.loadingSince = performance.now(); view.pages = 0; }
      view.pages++;
      view.ready = true; view.quiet = false; view.released = false; view.crashed = false; view.blocked = []; view.changed.clear(); view.waited = null; view.errors = []; view.tries.clear(); view.where = view.home = null; view.lost = null; view.compared = []; view.readyAt = performance.now();
      if (view.state !== 'original' || this.isProtected) this.send(view.state, { type: 'recording', answers: this.answers, choices: this.choices.requests, skip: skippedIn(this.choices, view.state), steps: view.pages > MOST_PAGES ? [] : this.place.steps });
    }
    else if (m.type === 'quiet') { view.quiet = true; view.home ??= view.where; }
    else if (m.type === 'seen' || m.type === 'arrived') {
      if (view.state === 'original') this.newest = m.seen;
      if (m.type === 'arrived') { view.lost = m.missing; view.home = view.where; }
      this.look(view, m.seen, !view.quiet);
    }
    else if (m.type === 'where') {
      if (new URL(m.where.address).origin !== this.site.origin) return;
      // What went wrong on the way belongs to the section before.
      if (!view.touched && m.where.at !== (view.where?.at ?? START)) view.errors.forEach((e) => { e.before = true; });
      view.where = m.where;
    }
    else if (m.type === 'gave-up') { if (view.state === 'slow' && !view.released && !view.waited && !(view.touched && view.seen && view.seen.path !== m.seen.path)) view.waited = m.seen; }
    else if (m.type === 'error') view.errors.push(m.error);
    else if (m.type === 'touched') view.touched = true;
    else if (m.type === 'worker') void this.sawWorker();
    else if (m.type === 'blocked') view.blocked.push({ what: m.what, why: m.why, missed: m.missed === true, early: !view.quiet, onTheWay: !view.quiet && this.phase === 'going', byUser: view.touched && !view.blocked.some((b) => b.what === m.what && !b.byUser) });
    else if (m.type === 'changed') { view.changed.set(m.request, m.fields); if (view.state === 'error') view.tries.set(m.request, [...(view.tries.get(m.request) ?? []), performance.now()]); }
    else if (m.type === 'recorded') this.keep(m.answer, view.state);
    for (const w of [...this.waiting]) if (w.state === view.state && w.type === m.type) { this.waiting.splice(this.waiting.indexOf(w), 1); w.done(m); }
    if (['ready', 'quiet', 'seen', 'arrived', 'gave-up', 'error', 'changed', 'alive'].includes(m.type)) this.judge();
    this.changedNow();
  }
  private keep(answer: Recorded, from: State) {
    this.size += answer.text?.length ?? 0;
    const kept = this.size > MAX_RECORDING ? { ...answer, text: null, tooLarge: true } : answer;
    // The same request worked before. Now the server says that nobody is signed in.
    if (this.phase !== 'loading' && kept.status === 401 && this.answers.some((a) => a.status < 300 && a.status > 0 && a.method === kept.method && a.url.split('?')[0] === kept.url.split('?')[0])) this.loginRanOut = true;
    this.answers.push(kept);
    for (const v of this.views.values()) if (v.state !== from && v.ready) this.send(v.state, { type: 'more', answer: kept });
  }
  private async sawWorker() {
    if (this.usesWorker) return;
    this.usesWorker = true;
    // Seen while loading, or after a code change: the rules have to follow at once.
    try { await turnOn(['worker-logout'], this.boardTab, this.site.hostname); if (this.isProtected) this.safety.push(...(await turnOn(['worker-save'], this.boardTab, this.site.hostname))); } catch { this.stop('Saving could not be blocked, so PageStates stopped.'); }
  }
  private send(state: State, m: FromBoard) { this.views.get(state)?.frame.contentWindow?.postMessage({ code: this.code, ...m }, this.site.origin); }
  private next(state: State, type: FromView['type'], ms: number): Promise<FromView | null> {
    return Promise.race([new Promise<FromView | null>((done) => this.waiting.push({ state, type, done })), wait(ms).then(() => null)]);
  }
  private go(phase: Phase) { this.phase = phase; this.changedNow(); }
  private stop(problem: string) {
    this.queue.length = 0;
    for (const v of [...this.views.values()]) if (v.state !== 'original' || !this.isProtected) { v.frame.remove(); this.views.delete(v.state); }
    this.problem = problem; this.go('stopped');
  }

  // ---------------------------------------------------------------- logins, through the extension's own channel only
  private async copyLogin(): Promise<void> {
    if (this.options.userTab === null) return;
    const read = await chrome.scripting.executeScript({ target: { tabId: this.options.userTab }, func: async () => ({ origin: location.origin, session: Object.entries(sessionStorage), cookie: document.cookie, worker: ((await navigator.serviceWorker?.getRegistrations().catch(() => [])) ?? []).length > 0 }) }).catch(() => []);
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
    // The login is copied before the page has loaded. When it has loaded and nothing came, nothing will.
    const loaded = new Promise<void>((ok) => frame.addEventListener('load', () => setTimeout(ok, 1_000)));
    frame.src = this.options.address;
    document.body.append(frame);
    await Promise.race([ready, loaded, wait(LONGEST_LOAD)]);
    frame.remove();
  }
  /** A login that was renewed while Original loaded goes back to the user's tab, or that tab would be signed out later. */
  private async giveLoginBack(): Promise<void> {
    if (this.options.userTab === null) return;
    const now: LoginAfterLoad | undefined = await Promise.race([chrome.tabs.sendMessage(this.boardTab, { readLogin: this.code }).catch(() => undefined), wait(2_000).then(() => undefined)]);
    if (!now) return;
    const old = new Map(this.login.session);
    const renewed = now.session.filter(([k, v]) => old.has(k) && old.get(k) !== v).map(([k, v]): [string, string, string] => [k, old.get(k)!, v]);
    if (!renewed.length && !now.cookieWrites.length) return;
    await chrome.scripting.executeScript({ target: { tabId: this.options.userTab }, args: [this.site.origin, renewed, now.cookieWrites], func: (origin: string, session: [string, string, string][], cookies: string[]) => {
      if (location.origin !== origin) return;
      for (const [key, before, after] of session) if (sessionStorage.getItem(key) === before) sessionStorage.setItem(key, after);
      for (const cookie of cookies) document.cookie = cookie;
    } }).catch(() => {});
  }
}
