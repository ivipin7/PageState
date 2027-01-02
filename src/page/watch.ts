// Watches the page for the board: is it quiet, what can a person see, and which errors happened.
import type { PageError, Seen } from '../core/warnings.ts';
import type { Engine } from './engine.ts';
import type { FromView } from './link.ts';
import { find, press, type Step, type Trail } from './steps.ts';

const later = setTimeout; // kept here, because a page may replace it
const STILL = 2_000, LONGEST_WAIT = 10_000;
const SETTLED = 500, RESTLESS = 2_000, PATIENCE = 5_000; // between two repeated clicks, and for a button that is not there yet
const MAX_LINES = 3_000, MAX_LINE = 300, MAX_ELEMENTS = 3_000, MAX_ERRORS = 20;
const NOT_DRAWN = /^(script|style|template|noscript|link|meta|br)$/;
const PICTURES = /^(img|svg|canvas|video|picture|progress|meter|iframe|input|select|textarea)$/;
// Google's language chooser. It loads in its own time and sometimes not at all, so one view has it and the next one does not.
const CHOOSER = '.goog-te-gadget';

export interface Watch { go(steps: Step[], patience?: number): void; here(steps: Step[]): void }
/** A clock or a counter goes on for ever, and only its numbers change. */
function isOnlyNumbers(m: MutationRecord): boolean {
  const plain = (text: string) => text.replace(/\p{N}+/gu, '');
  if (m.type === 'characterData') return plain(m.oldValue ?? '') === plain((m.target as Text).data);
  const [before, after] = [m.removedNodes, m.addedNodes].map((nodes) => [...nodes]);
  return before.length > 0 && before.length === after.length && [...before, ...after].every((n) => n instanceof Text) && plain(before.map((n) => n.textContent).join('')) === plain(after.map((n) => n.textContent).join(''));
}

/** Quiet: no data request is waiting, and no words have changed for 2 seconds. Some pages never stop, so there is a limit. */
export function watchPage(engine: Engine, trail: Trail, tell: (m: FromView) => void): Watch {
  let last = performance.now(), loaded = 0, isQuiet = false, isNew = true, sent = '';
  new MutationObserver((all) => { isNew = true; if (!all.every(isOnlyNumbers)) last = performance.now(); }).observe(document, { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
  new MutationObserver(() => { isNew = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-selected', 'aria-current'] });
  const report = () => {
    if (!isNew) return;
    isNew = false;
    const seen = look(), text = JSON.stringify(seen);
    if (text !== sent) { sent = text; tell({ type: 'seen', seen }); }
  };
  // The clicks that lead to the place the board is about. The page is not quiet before it is there.
  let steps: Step[] = [], patience = PATIENCE, isWalking = false, since = 0, done = 0, whole: Step[] = [], missed: Step[] = [];
  const arrive = (missing: string | null) => {
    // All views that got there are at the same place, also when one of them did not need every click.
    if (missing !== null && done) trail.isAt([...whole, { ...whole[0], name: 'somewhere else' }]);
    else if (missing === null && done < whole.length) trail.isAt(whole);
    // The button may come later, for example when the app has given up asking, or when Slow gets its data.
    missed = missing !== null && !done ? whole : [];
    steps = []; isWalking = false; isNew = true; tell({ type: 'arrived', missing, seen: look() });
  };
  const walk = (now: number) => {
    if (!steps.length) return arrive(null);
    // What is missing may be there in a narrow window only, such as "Menu". Then the next one counts.
    for (const [i, step] of steps.entries()) {
      // Some menus open only while the mouse is over them. Their buttons are there, but nobody can see them now.
      const button = find(step, { isLong: engine.state === 'long', isHidden: step === steps.at(-1) });
      if (!button) continue;
      if (!done) report(); // how the page looked before
      steps = steps.slice(i + 1); done++; since = last = loaded = now;
      trail.add(step); press(button);
      return;
    }
    if (now - since > patience) arrive(steps.at(-1)!.name); // the one that the user knows as the place
  };
  const tick = () => {
    const now = performance.now();
    if (engine.pending) last = now;
    if (document.readyState !== 'complete' || !engine.hasRecording) return;
    loaded ||= now;
    // Some pages never settle, for example when they show other news every second.
    if (isWalking) { since ||= now; if (now - last >= SETTLED || (now - since > RESTLESS && !engine.pending) || now - since > patience) walk(now); return; }
    if (now - last < STILL && now - loaded < LONGEST_WAIT) return;
    clearInterval(timer);
    isQuiet = true; report(); tell({ type: 'where', where: trail.where }); tell({ type: 'quiet' });
  };
  let timer = setInterval(tick, 100);
  const go = (all: Step[], longest = PATIENCE) => {
    if (!all.length) return;
    steps = whole = all; patience = longest; missed = []; isWalking = true; isQuiet = false; since = done = loaded = 0; last = performance.now();
    clearInterval(timer); timer = setInterval(tick, 100);
  };
  setInterval(() => {
    if (!isQuiet) return;
    report();
    if (missed.length && !isTouched && find(missed[0], { isLong: engine.state === 'long' })) go(missed);
  }, 1_000);
  for (const type of ['popstate', 'hashchange']) window.addEventListener(type, () => { isNew = true; });

  // The page is as it was while it waited: it hears about this only afterwards.
  let isTouched = false, hasGivenUp = false;
  engine.onGiveUp = (a, isTooLong) => {
    // Without a time limit, it may only be a part of the page that went away while loading, or after a click.
    if (hasGivenUp || (!isTooLong && (!isQuiet || isTouched))) return;
    const seen = look(), say = () => { if (hasGivenUp) return; hasGivenUp = true; tell({ type: 'gave-up', seen }); };
    // A live code update stops a request and asks again at once. Then the page is still waiting.
    if (isTooLong) say(); else later(() => { if (!engine.isWaitingFor(a)) say(); }, 50);
  };

  // From the first real click or key on, a change may come from the user.
  const touch = (e: Event) => { if (!e.isTrusted) return; isTouched = true; tell({ type: 'touched' }); for (const t of ['pointerdown', 'keydown']) window.removeEventListener(t, touch, true); };
  const listen = () => { isTouched = false; for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, touch, true); };
  listen();
  watchErrors(tell);
  return {
    go,
    here(all) { trail.isAt(all); listen(); isNew = true; sent = ''; report(); },
  };
}

/** Many frameworks catch an error themselves and only log it, so an uncaught error is not enough. */
function watchErrors(tell: (m: FromView) => void) {
  let left = MAX_ERRORS;
  const note = (how: PageError['how'], error: any) => {
    try {
      if (!left || typeof error !== 'object' || error === null || typeof error.message !== 'string' || typeof error.stack !== 'string') return;
      left--;
      tell({ type: 'error', error: { how, name: String(error.name).slice(0, 100), text: error.message.split('\n')[0].slice(0, 300) } });
    } catch { /* a strange error object must not break the page */ }
  };
  window.addEventListener('error', (e) => note('uncaught', e.error));
  window.addEventListener('unhandledrejection', (e) => note('rejected', e.reason));
  const real = console.error;
  console.error = function (...all: unknown[]) { all.slice(0, 5).forEach((x) => note('logged', x)); return real.apply(this, all); };
}

/** The visible text, line by line. Text inside a shadow root is not part of this. That also leaves out the error windows of Vite and Next.js. */
export const linesOf = (body: HTMLElement | null) => textOf(body).split(/[\n\t]+/).map((l) => l.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE)).filter(Boolean).slice(0, MAX_LINES);

const isShown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const namesOf = (what: string) => [...document.querySelectorAll<HTMLElement>(what)].filter(isShown).slice(0, 100).flatMap((el) => el.innerText.split('\n')).map((l) => l.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE)).filter(Boolean);
export const titlesOf = () => namesOf('h1, h2, [role=heading][aria-level="1"], [role=heading][aria-level="2"]');
/** Two tabs of a page may have the same text. Then only this tells them apart. */
export const chosenOf = () => namesOf('[role=tab][aria-selected=true], [aria-current]:not([aria-current=false])');

function look(): Seen {
  const { body, scrollingElement: root } = document, lines = linesOf(body);
  const route = /^#!?\//.test(location.hash) ? location.hash.split('?')[0] : '';
  return { lines, drawn: body ? countDrawn(body) : 0, busy: findBusy(), wider: root ? Math.max(0, root.scrollWidth - root.clientWidth) : 0, path: (location.pathname + route).slice(0, 1_000), titles: titlesOf(), chosen: chosenOf() };
}

/** The visible text of the page, without the language chooser: that says nothing about the page itself. */
function textOf(body: HTMLElement | null): string {
  let text = body?.innerText ?? '';
  for (const el of document.querySelectorAll<HTMLElement>(CHOOSER)) if (el.checkVisibility()) text = text.replace(el.innerText.trim(), '');
  return text;
}

/** Spinners and grey placeholder boxes nearly always use an animation that never ends. */
function findBusy(): string[] {
  const names: string[] = [];
  const isVisible = (el: Element | null | undefined) => !!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  for (const a of document.getAnimations()) {
    const effect = a.effect as KeyframeEffect | null;
    if (a.playState === 'running' && effect?.getTiming().iterations === Infinity && isVisible(effect.target)) names.push(((a as CSSAnimation).animationName ?? 'animation').slice(0, 100));
  }
  for (const el of document.querySelectorAll('[aria-busy=true], [role=progressbar]:not([aria-valuenow]), progress:not([value])')) if (isVisible(el)) names.push('busy');
  return names.slice(0, 200).sort();
}

function countDrawn(body: HTMLElement): number {
  const screen = window.innerWidth * window.innerHeight;
  let drawn = 0, left = MAX_ELEMENTS;
  for (const el of body.querySelectorAll('*')) {
    if (!left--) break;
    if (NOT_DRAWN.test(el.localName) || (el as SVGElement).ownerSVGElement) continue;
    const { width, height } = el.getBoundingClientRect();
    if (width < 4 || height < 4 || width * height > screen * 0.9) continue; // the page's own background does not count
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest(CHOOSER)) continue;
    if (PICTURES.test(el.localName)) { drawn++; continue; }
    const s = getComputedStyle(el);
    if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat((s as any)[`border${side}Width`]) > 0)) drawn++;
  }
  return drawn;
}
