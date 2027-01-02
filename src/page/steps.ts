// The clicks that lead to a section without an address of its own, such as a tab that an app keeps only in memory.
// The user's tab remembers them, and the views repeat them. What somebody types is never part of it.
import { isLogout } from '../core/requests.ts';

/** One click, described well enough to find the same thing in another copy of the page. */
export interface Step {
  /** Its role, or the name of its tag. */
  kind: string;
  /** What a person calls it, such as "Settings". */
  name: string;
  /** The ID that the app gave it, if there is one. */
  id: string;
  /** The tags around it. A menu and a list may both have a "Messages", and the list may be empty in another state. */
  path: string;
  /** Which one it was, of all with this name and these tags around them. */
  nth: number;
  of: number;
}
export const MAX_STEPS = 12, MAX_NAME = 100, MAX_PATH = 500;
/** Where a page is: its address, the clicks since that address, and the names of all clicks since it loaded. */
export interface Where { address: string; steps: Step[]; at: string }
export const placeKey = (steps: readonly Step[]) => JSON.stringify(steps.map((s) => s.name || s.id || s.kind));

const CLICKABLE = 'a[href], button, summary, label, input, select, textarea, [contenteditable], [role=button], [role=link], [role=tab], [role^=menuitem], [role=option], [role=treeitem], [role=checkbox], [role=radio], [role=switch]';
// Typing and switches are not a way to a place. A switch that was saved would even be turned back.
const NOT_A_WAY = 'label, select, textarea, [contenteditable], [role=checkbox], [role=radio], [role=switch], [role=menuitemcheckbox], [role=menuitemradio], input:not([type=button], [type=image])';
const SIGN_OUT = /^(log|sign)[\s-]?(out|off)\b/i;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
/** A counter, such as "Messages 3", is different in every state. */
const withoutNumbers = (name: string) => clean(name.replace(/\p{N}+/gu, ''));
const nameOf = (el: HTMLElement) => clean(el.getAttribute('aria-label') || el.innerText || (el as HTMLInputElement).value || el.title || el.querySelector('img')?.alt || '');
const kindOf = (el: Element) => el.getAttribute('role') ?? el.localName;
/** Such as "button li ul nav body". */
const pathOf = (el: Element) => { const tags: string[] = []; for (let e: Element | null = el; e; e = e.parentElement) tags.push(e.localName); return tags.join(' ').slice(0, MAX_PATH); };
const isPointer = (el: Element) => getComputedStyle(el).cursor === 'pointer';
const isVisible = (el: HTMLElement) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
const isOn = (el: HTMLElement) => !el.matches(':disabled, [aria-disabled=true]');

/** What a click was meant for: a button or a link, or the whole box that shows a hand when the mouse is over it. */
function targetOf(el: Element | undefined): HTMLElement | null {
  const known = el?.closest?.<HTMLElement>(CLICKABLE);
  if (known) return known.matches(NOT_A_WAY) ? null : known;
  let box: Element | null = null;
  for (let e: Element | null | undefined = el; e && e !== document.body && isPointer(e); e = e.parentElement) box = e;
  return box instanceof HTMLElement ? box : null;
}

/** Every element like this one, also inside open web components. */
function allOf(kind: string, root: Document | ShadowRoot = document): HTMLElement[] {
  const inside = [...root.querySelectorAll('*')].flatMap((el) => (el.shadowRoot ? allOf(kind, el.shadowRoot) : []));
  const own = [...root.querySelectorAll<HTMLElement>(`${CSS.escape(kind)}, [role="${CSS.escape(kind)}"]`)];
  return [...own.filter((el) => kindOf(el) === kind), ...inside];
}
const isBox = (el: Element) => !el.matches(CLICKABLE);
/** All that could be meant by a name. A box counts only if it can be clicked, and its text is not read when it holds half the page. */
const named = (kind: string, is: (name: string) => boolean, isSeen = isVisible) => allOf(kind).filter((el) => (el.textContent ?? '').length < 2_000 && is(nameOf(el)) && isOn(el) && isSeen(el) && (!isBox(el) || isPointer(el)));

function describe(from: Element | undefined): Step | null {
  const el = targetOf(from);
  if (!el) return null;
  const name = nameOf(el), kind = kindOf(el), link = el instanceof HTMLAnchorElement ? el : null;
  if (SIGN_OUT.test(name) || (link && (isLogout(link.href) || link.download || /^_blank$/i.test(link.target)))) return null;
  // A form is sent with what somebody typed, and that is not known here.
  if (el.matches('form [type=submit], form button:not([type])')) return null;
  const path = pathOf(el), same = named(kind, (n) => n === name).filter((other) => pathOf(other) === path);
  return { kind, name, id: el.id.slice(0, MAX_NAME), path, nth: Math.max(0, same.indexOf(el)), of: Math.max(1, same.length) };
}

/** Finds the same thing in this copy of the page, or nothing. It never guesses between two. `isHidden`: also when nobody can see it now. */
export function find(step: Step, { isLong = false, isHidden = false } = {}): HTMLElement | null {
  const pick = (all: HTMLElement[]) => {
    const same = all.filter((el) => pathOf(el) === step.path);
    if (same.length === step.of) return same[step.nth] ?? null;
    return all.length === 1 && step.of === 1 ? all[0] : null; // the page is built a little differently here
  };
  const plain = withoutNumbers(step.name);
  return pick(named(step.kind, (n) => n === step.name))
    ?? (step.id ? ((el) => (el && kindOf(el) === step.kind && isOn(el) && isVisible(el) ? el : null))(document.getElementById(step.id)) : null)
    ?? (plain ? pick(named(step.kind, (n) => withoutNumbers(n) === plain)) : null)
    // Long text makes a name from the data longer, but it still begins the same way.
    ?? (isLong && step.name ? pick(named(step.kind, (n) => n.startsWith(`${step.name} `))) : null)
    ?? (isHidden && step.name ? pick(named(step.kind, (n) => n === step.name, (el) => !isVisible(el))) : null);
}

/** Clicks it like a mouse does. Some menus already open when the button goes down. */
export function press(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const how = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...how, buttons: 1 }));
  if (el.dispatchEvent(new MouseEvent('mousedown', { ...how, buttons: 1 }))) el.focus({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', how));
  el.dispatchEvent(new MouseEvent('mouseup', how));
  el.dispatchEvent(new PointerEvent('click', how));
}

// "#" alone goes nowhere, and old links use it for buttons.
const addressNow = () => location.href.replace(/#$/, '');

/** Remembers the clicks since the page loaded or its address changed. Everything before that is in the address. */
export class Trail {
  private steps: Step[] = [];
  private names: string[] = [];
  private address = addressNow();
  private down: Step | null | undefined;

  constructor(private changed: () => void = () => {}) {
    // Before the page reacts, because the button may be gone or renamed right after.
    window.addEventListener('pointerdown', (e) => { if (e.isTrusted) this.down = this.read(e); }, { capture: true, passive: true });
    window.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      // A click with the keyboard has no pointer.
      const step = e.detail && this.down !== undefined ? this.down : this.read(e);
      this.down = undefined;
      if (step && !e.ctrlKey && !e.metaKey && !e.shiftKey) this.add(step);
    }, { capture: true, passive: true });
    // With the arrow keys, many tabs open when they get the focus. There is no click then.
    window.addEventListener('focusin', (e) => {
      const el = e.composedPath()[0] as Element, isOpen = () => el.getAttribute('aria-selected') === 'true';
      if (!e.isTrusted || this.down !== undefined || !el.matches?.('[role=tab]')) return;
      const step = this.read(e);
      setTimeout(() => { if (step && isOpen() && step.name !== this.steps.at(-1)?.name) this.add(step); }, 100);
    }, { capture: true, passive: true });
    (window as any).navigation?.addEventListener('currententrychange', () => this.follow());
  }
  private read(e: Event): Step | null { try { return describe(e.composedPath()[0] as Element); } catch { return null; } }
  private follow() {
    const now = addressNow();
    if (now === this.address) return;
    this.address = now; this.steps = []; this.changed();
  }
  add(step: Step) {
    this.follow();
    this.steps = [...this.steps, step].slice(-MAX_STEPS); this.names = [...this.names, step.name || step.id || step.kind].slice(-MAX_STEPS);
    this.changed();
  }
  /** The page is now at the place that these clicks lead to, whatever way it took. */
  isAt(steps: readonly Step[]) { this.follow(); this.names = JSON.parse(placeKey(steps)); this.changed(); }
  get where(): Where { this.follow(); return { address: this.address, steps: this.steps, at: JSON.stringify(this.names) }; }
}
