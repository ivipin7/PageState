// Decides what each request in this view gets, and records what Original receives.
import { Recording, type Asked, type Recorded } from '../core/match.ts';
import { decide, isJson, isRead, requestName, whyOff, type Action } from '../core/requests.ts';
import { changeAnswer, holdsPageData, type Json, type State } from '../core/states.ts';
import type { FromView } from './link.ts';

const MAX_ANSWER = 5 * 1024 * 1024;
const NO_BODY = [101, 204, 205, 304];
// An answer never comes faster than the real one did. Next.js pages fail with "Hydration failed" when
// data arrives before the page has started. The limit keeps the board quick.
const LONGEST_DELAY = 1000;
const later = setTimeout; // kept here, because a page may replace it
const gate = () => { let open!: () => void; const passed = new Promise<void>((ok) => (open = ok)); return { passed, open }; };

export class Engine {
  readonly recording = new Recording();
  private choices: Record<string, boolean> = {};
  private skip: string[] = [];
  private arrived = gate();
  private released = gate();
  private held: ReturnType<typeof gate> | null = null;
  /** Until then, a simulated view waits. */
  hasRecording = false;
  private open = new Set<Asked>();
  private started = new WeakMap<Asked, number>();
  private late = new Set<Asked>();
  private stopped = new WeakSet<Asked>();
  /** Slow: the page stopped waiting for this request, because it took too long or for another reason. */
  onGiveUp: ((a: Asked, isTooLong: boolean) => void) | null = null;
  private atPrivate: (() => void)[] = [];

  constructor(readonly state: State, public protectedNow: boolean, private tell: (m: FromView) => void) {
    // Original makes the recording itself. Only after it reloads does it need the one the board kept.
    this.hasRecording = state === 'original' && !protectedNow;
  }

  // ---- from the board
  receive(answers: Recorded[], choices: Record<string, boolean>, skip: string[]) {
    answers.forEach((a) => this.recording.add(a));
    this.choices = choices; this.skip = skip; this.hasRecording = true; this.arrived.open();
  }
  release() { this.late.clear(); this.released.open(); }
  hold() { this.held ??= gate(); }
  /** Runs `stop` as soon as this view may no longer use the real storage. */
  whenPrivate(stop: () => void) { this.atPrivate.push(stop); }
  goPrivate() { this.atPrivate.splice(0).forEach((stop) => stop()); }
  protect() { this.protectedNow = true; this.held?.open(); this.held = null; }

  // ---- for the page
  get pending() { return this.open.size; }
  /** Slow: waits until the data may arrive. */
  private async arrival(a: Asked) { if (!this.stopped.has(a)) this.late.add(a); await this.released.passed; }
  stopsWaiting(a: Asked, isTooLong: boolean) { this.stopped.add(a); try { if (this.late.delete(a)) this.onGiveUp?.(a, isTooLong); } catch { /* the page has to go on */ } }
  /** Slow: the same request is waiting, for example because the page asked again at once. */
  isWaitingFor(a: Asked) { return [...this.late].some((x) => x.method === a.method && x.url === a.url && x.body === a.body); }
  get writesPending() { return [...this.open].some((a) => !isRead(a.method)); }
  get blocksWrites() { return this.protectedNow || this.held !== null; }
  isOn = (a: Asked) => this.choices[requestName(a.method, a.url, a.body)] ?? whyOff(a.url) === null;

  /** Something this request has to wait for before it can be decided, or null. */
  mustWait(a: Asked): Promise<void> | null {
    const isWrite = !isRead(a.method);
    if (this.state !== 'original') return this.hasRecording ? null : this.arrived.passed;
    if (this.held && isWrite) return this.held.passed.then(() => this.mustWait(a) ?? undefined);
    return this.protectedNow && isWrite && !this.hasRecording ? this.arrived.passed : null;
  }
  private find(a: Asked): Recorded | null {
    return this.recording.find(a) ?? (whyOff(a.url) === 'Login' ? this.recording.newestFor(a.method, a.url) : null);
  }
  /**
   * Original sent this too, with other content such as the time, and its answer holds nothing that a state changes.
   * Then the page gets that answer again. An invented one would crash a page that reads numbers from it.
   */
  private sameAsBefore(name: string): Recorded | null {
    const before = this.recording.all().filter((r) => requestName(r.method, r.url, r.body) === name);
    return before.every((r) => !holdsPageData(r.text)) ? before.at(-1) ?? null : null;
  }
  decide(a: Asked): Action {
    const r = this.find(a);
    const recorded = !r ? null : isRead(a.method) && r.text === null && r.status !== 0 && !r.tooLarge ? 'other' : 'data';
    return decide({ state: this.state, protectedNow: this.protectedNow, method: a.method, url: a.url, recorded, on: this.isOn(a) });
  }

  /** Lets a request through and keeps a copy of what came back. */
  async native(a: Asked, send: () => Promise<Response>): Promise<Response> {
    this.begin(a);
    try {
      const r = await send();
      if (r.type !== 'opaque' && r.type !== 'opaqueredirect') await this.keep(a, r.clone());
      return r;
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) this.record({ ...a, status: 0, statusText: '', headers: [], text: null });
      throw e;
    } finally { this.open.delete(a); }
  }
  begin(a: Asked) { this.open.add(a); this.started.set(a, performance.now()); return () => { this.open.delete(a); }; }
  record(r: Recorded) { this.recording.add(r); this.tell({ type: 'recorded', answer: r }); }
  async keep(a: Asked, r: Response): Promise<void> {
    const base = { ...a, status: r.status, statusText: r.statusText, headers: [...r.headers], took: Math.round(performance.now() - (this.started.get(a) ?? performance.now())) };
    if (isRead(a.method) && !isJson(r.headers.get('content-type') ?? '')) return this.record({ ...base, text: null });
    // An endless answer, such as a chat stream, must not keep the page waiting.
    if (/event-stream|ndjson/.test(r.headers.get('content-type') ?? '')) return this.record({ ...base, text: null, tooLarge: true });
    const text = await r.text();
    this.record(text.length > MAX_ANSWER ? { ...base, text: null, tooLarge: true } : { ...base, text });
  }

  /** The answer for everything that is not simply let through. */
  async answer(action: Exclude<Action, 'native'>, a: Asked, ask: () => Promise<Response>): Promise<Response> {
    const r = this.find(a);
    const name = requestName(a.method, a.url, a.body);
    if (action === 'block') {
      const on = this.isOn(a); // a request that is switched off is never slow or broken
      // Then the page got what this state gives, or lost nothing.
      const isSimulated = on && (this.state === 'error' || this.state === 'slow');
      if (isSimulated) this.tell({ type: 'changed', request: name, fields: [] });
      const before = isRead(a.method) ? null : this.sameAsBefore(name);
      const isRight = isRead(a.method) || isSimulated || a.unreadable || whyOff(a.url) === 'Tracking' || before !== null;
      this.tell({ type: 'blocked', what: `${a.method} ${new URL(a.url).pathname}`, why: isRead(a.method) ? 'It logs out' : 'It may change data', missed: !isRight });
      if (on && this.state === 'error') return serverError(a);
      if (on && this.state === 'slow') await this.arrival(a);
      return build(a, before ?? { status: 200, statusText: 'OK', headers: [['content-type', 'application/json']], text: '{"data":null}' });
    }
    if (r?.took && (action === 'fail' || action === 'recorded' || action === 'changed')) await new Promise((ok) => later(ok, Math.min(r.took!, LONGEST_DELAY)));
    if (action === 'fail') { this.tell({ type: 'changed', request: name, fields: [] }); return serverError(a); }
    if (action === 'wait') {
      this.tell({ type: 'changed', request: name, fields: [] });
      await this.arrival(a);
      return r && r.text !== null ? build(a, r) : isRead(a.method) ? this.native(a, ask) : build(a, { status: 200, statusText: 'OK', headers: [['content-type', 'application/json']], text: '{"data":null}' });
    }
    if (action === 'recorded') return r!.tooLarge && isRead(a.method) ? ask() : build(a, r!);
    // changed, or ask the server first and then change it
    let source = r;
    if (action === 'ask' || (r?.tooLarge && isRead(a.method))) {
      const fresh = await this.native(a, ask);
      source = this.recording.find(a);
      if (source?.text == null) return fresh;
    }
    if (!source || source.text === null) return build(a, source ?? { status: 0, statusText: '', headers: [], text: null });
    let json: Json;
    try { json = JSON.parse(source.text); } catch { return build(a, source); }
    const changed = changeAnswer(this.state as 'empty' | 'long' | 'missing', json, this.skip);
    this.tell({ type: 'changed', request: name, fields: changed.fields });
    return build(a, { ...source, text: JSON.stringify(changed.json) });
  }
}

const serverError = (a: Asked) => build(a, { status: 500, statusText: 'Internal Server Error', headers: [['content-type', 'application/json']], text: '{"message":"Internal Server Error (simulated by PageStates)"}' });

function build(a: Asked, r: Pick<Recorded, 'status' | 'statusText' | 'headers' | 'text'>): Response {
  if (r.status === 0) throw new TypeError('Failed to fetch');
  const headers = r.headers.filter(([name]) => !/^content-(encoding|length)$/i.test(name));
  const response = new Response(NO_BODY.includes(r.status) || a.method === 'HEAD' ? null : r.text ?? '', { status: r.status, statusText: r.statusText, headers });
  Object.defineProperty(response, 'url', { value: a.url });
  return response;
}
