// Watches the page for the board: is it quiet, what can a person see, and which errors happened.
import type { PageError, Seen } from '../core/warnings.ts';
import type { Engine } from './engine.ts';
import type { FromView } from './link.ts';

const later = setTimeout; // kept here, because a page may replace it
const STILL = 2_000, LONGEST_WAIT = 10_000;
const MAX_LINES = 3_000, MAX_LINE = 300, MAX_ELEMENTS = 3_000, MAX_ERRORS = 20;
const NOT_DRAWN = /^(script|style|template|noscript|link|meta|br)$/;
const PICTURES = /^(img|svg|canvas|video|picture|progress|meter|iframe|input|select|textarea)$/;
// Google's language chooser. It loads in its own time and sometimes not at all, so one view has it and the next one does not.
const CHOOSER = '.goog-te-gadget';

/** Quiet: no data request is waiting, and the text has not changed for 2 seconds. A clock never stops, so there is a limit. */
export function watchPage(engine: Engine, tell: (m: FromView) => void) {
  let last = performance.now(), loaded = 0, isQuiet = false, isNew = true, sent = '';
  new MutationObserver(() => { last = performance.now(); isNew = true; }).observe(document, { subtree: true, childList: true, characterData: true });
  new MutationObserver(() => { isNew = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  const report = () => {
    if (!isNew) return;
    isNew = false;
    const seen = look(), text = JSON.stringify(seen);
    if (text !== sent) { sent = text; tell({ type: 'seen', seen }); }
  };
  const timer = setInterval(() => {
    const now = performance.now();
    if (engine.pending) last = now;
    if (document.readyState !== 'complete') return;
    loaded ||= now;
    if (now - last < STILL && now - loaded < LONGEST_WAIT) return;
    clearInterval(timer);
    isQuiet = true; report(); tell({ type: 'quiet' });
  }, 100);
  setInterval(() => { if (isQuiet) report(); }, 1_000);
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
  for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, touch, true);
  watchErrors(tell);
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

function look(): Seen {
  const { body, scrollingElement: root } = document;
  // Text inside a shadow root is not part of this. That also leaves out the error windows of Vite and Next.js.
  const lines = textOf(body).split(/[\n\t]+/).map((l) => l.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE)).filter(Boolean).slice(0, MAX_LINES);
  const route = /^#!?\//.test(location.hash) ? location.hash.split('?')[0] : '';
  return { lines, drawn: body ? countDrawn(body) : 0, busy: findBusy(), wider: root ? Math.max(0, root.scrollWidth - root.clientWidth) : 0, path: (location.pathname + route).slice(0, 1_000) };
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
