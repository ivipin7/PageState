// A plain board for now. The designed one comes with the next step.
import { Session, type View } from './session.ts';

const NAMES = { original: 'Original', empty: 'Empty', slow: 'Slow', error: 'Server error', long: 'Long text', missing: 'Missing data' };
const query = new URLSearchParams(location.search);
const grid = document.getElementById('views')!, status = document.getElementById('status')!, note = document.getElementById('note')!;
const lines = new Map<string, HTMLElement>();

function place(view: View) {
  const card = document.createElement('section'), title = document.createElement('h2'), box = document.createElement('div'), line = document.createElement('p');
  title.textContent = NAMES[view.state]; box.className = 'box'; box.append(view.frame); card.append(title, box, line);
  document.getElementById(`card-${view.state}`)?.remove(); card.id = `card-${view.state}`; lines.set(view.state, line);
  grid.append(card);
}
function show() {
  status.textContent = session.problem || { starting: 'Starting...', loading: 'Loading your page...', protecting: 'Blocking saves...', simulating: 'Loading the other views...', done: 'Ready. Saving is blocked on this board.', stopped: '' }[session.phase];
  note.textContent = session.usesWorker ? 'This app uses a background worker. While this board is open, saving may also be blocked in your other localhost tabs that use one.' : '';
  for (const v of session.views.values()) {
    const nothing = v.quiet && ['empty', 'long', 'missing'].includes(v.state) && ![...v.changed.values()].some((f) => f.length);
    lines.get(v.state)!.textContent = [v.blocked.length ? `Blocked: ${v.blocked.map((b) => b.what).join(', ')}` : '', nothing ? 'Nothing to change here.' : ''].filter(Boolean).join(' ');
  }
}

const address = query.get('url') ?? '';
const allowed = URL.canParse(address) && ['http:', 'https:'].includes(new URL(address).protocol);
const local = allowed && ['localhost', '127.0.0.1'].includes(new URL(address).hostname);
const session = new Session(local ? address : 'http://localhost/', query.get('tab') ? Number(query.get('tab')) : null, place, () => show());
if (!allowed) status.textContent = 'Open your app first, then click PageStates.';
else if (!local) status.textContent = 'PageStates works on localhost for now.';
else {
  document.getElementById('address')!.textContent = new URL(address).host + new URL(address).pathname;
  document.getElementById('reload')!.onclick = () => void session.reloadAll();
  document.getElementById('finish')!.onclick = () => session.letItFinish();
  Object.assign(globalThis, { session });
  void session.start();
}
