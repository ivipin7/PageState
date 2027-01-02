// The first script in every localhost frame. It stops at once unless it is in a view on our own board.
import { STATES, type State } from '../core/states.ts';
import { Engine } from './engine.ts';
import { isolate, MARK } from './isolate.ts';
import { onOurBoard, readName, writeName, type FromBoard, type FromView } from './link.ts';
import { installNetwork } from './network.ts';
import { Trail } from './steps.ts';
import { watchPage } from './watch.ts';

const viewAbove = (() => { try { return window.parent === window ? null : (window.parent as any)[MARK]; } catch { return null; } })();
const outermost = location.ancestorOrigins[location.ancestorOrigins.length - 1];
const view = readName(window.name);

if (!outermost?.startsWith('chrome-extension://')) { /* a normal tab, or another website */ }
else if (viewAbove) viewAbove.install(window); // a frame inside a view shares its role and storage
else if (view && STATES.includes(view.state as State) && window.parent === window.top) onOurBoard(() => run(view.state as State, view.code, view.isPrivate, outermost));

function run(state: State, code: string, wasPrivate: boolean, board: string) {
  const tell = (m: FromView) => window.parent.postMessage({ code, state, ...m }, board);
  const startPrivate = state !== 'original' || wasPrivate;

  // Hide the frame's name from the page, but keep it, so a reload still knows its role.
  const name = Object.getOwnPropertyDescriptor(window, 'name')!;
  let shown = '';
  Object.defineProperty(window, 'name', { configurable: true, enumerable: true, get: () => shown, set: (v) => { shown = String(v); } });

  const engine = new Engine(state, startPrivate, tell);
  const storage = isolate(`${code}-${state}`, startPrivate, (what) => tell({ type: 'blocked', what, why: 'It may change data' }), (w) => installNetwork(w, engine, tell));

  window.addEventListener('message', (e) => {
    if (e.origin !== board || e.data?.code !== code) return;
    e.stopImmediatePropagation(); // the page never sees these
    const m = e.data as FromBoard;
    if (m.type === 'recording') { engine.receive(m.answers, m.choices, m.skip); watch.go(m.steps); }
    else if (m.type === 'more') engine.recording.add(m.answer);
    else if (m.type === 'release') engine.release();
    else if (m.type === 'clickable') engine.protect();
    else if (m.type === 'hold') void hold();
    else if (m.type === 'there') tell({ type: 'alive' });
    else if (m.type === 'go' && engine.protectedNow) watch.go(m.steps, m.patience); // never while something could still be saved
    else if (m.type === 'here') watch.here(m.steps);
  }, true);

  async function hold() {
    engine.hold();
    const limit = performance.now() + 5000;
    while (engine.writesPending && performance.now() < limit) await new Promise((ok) => setTimeout(ok, 50));
    engine.goPrivate(); // first, so that no worker writes to a database while it is copied
    const { refused } = await storage.goPrivate(STATES.filter((s) => s !== 'original').map((s) => `${code}-${s}`));
    name.set!.call(window, writeName({ state, code, isPrivate: true }));
    tell({ type: 'held', notCopied: refused });
  }

  window.addEventListener('keydown', (e) => {
    // Dialogs in the page use Esc too, so they come first.
    if (e.isTrusted && e.key === 'Escape' && !document.querySelector('dialog[open], [role=dialog], [popover]:popover-open')) setTimeout(() => { if (!e.defaultPrevented) tell({ type: 'escape' }); });
  });

  tell({ type: 'ready', state });
  setInterval(() => tell({ type: 'alive' }), 1000);
  const trail: Trail = new Trail(() => tell({ type: 'where', where: trail.where }));
  const watch = watchPage(engine, trail, tell);
}
