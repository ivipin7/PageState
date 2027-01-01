// Starts the board for the page that was clicked.
import { render } from 'preact';
import { STATES, type State } from '../core/states.ts';
import { Board } from './components/Board.tsx';
import { Glyph } from './components/Glyph.tsx';
import { Welcome } from './components/Welcome.tsx';
import { agree, hasAgreed } from './consent.ts';
import { Session } from './session.ts';

const query = new URLSearchParams(location.search), address = query.get('url') ?? '';
const root = document.getElementById('root')!;
const site = URL.canParse(address) ? new URL(address) : null;

if (!site || !['http:', 'https:'].includes(site.protocol)) say('Open your app first, then click PageStates.');
else if (!['localhost', '127.0.0.1'].includes(site.hostname)) say('PageStates works on localhost for now.');
else void begin(site);

async function begin(site: URL) {
  document.title = `PageStates: ${site.host}${site.pathname}`;
  if (!(await hasAgreed())) {
    await new Promise<void>((ok) => render(<Welcome agree={ok} />, root));
    await agree();
    render(null, root);
  }
  const boxes = new Map<State, HTMLElement>();
  let redraw = () => {};
  const session = new Session({
    address,
    userTab: query.get('tab') ? Number(query.get('tab')) : null,
    oneByOne: query.has('one'),
    without: STATES.filter((s) => s !== 'original' && query.get('without')?.split(',').includes(s)),
  }, (view) => boxes.get(view.state)!.append(view.frame), () => redraw());
  render(<Board session={session} boxes={boxes} watch={(f) => { redraw = f; }} />, root);
  Object.assign(globalThis, { session });
  void session.start();
}

function say(text: string) { render(<div class="alone"><Glyph state="empty" /><h1>PageStates</h1><p id="status">{text}</p></div>, root); }
