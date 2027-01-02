// The whole screen: six small views, or one at full size.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { STATES, type State } from '../../core/states.ts';
import { feedbackLink } from '../feedback.ts';
import { findRequests } from '../found.ts';
import type { Session } from '../session.ts';
import { ALL_OFF, ELSEWHERE, INTRO, isCounted, list, LOGIN_RAN_OUT, MEANS, NAMES, NO_REQUESTS, noteFor, progress, WORKER } from '../text.ts';
import { Actions } from './Actions.tsx';
import { Card } from './Card.tsx';
import { RequestChoices } from './Choices.tsx';
import { Glyph } from './Glyph.tsx';
import { FullWarnings } from './Warnings.tsx';

function Tabs({ session, open }: { session: Session; open: State }) {
  const move = (e: KeyboardEvent) => {
    const at = STATES.indexOf(open), last = STATES.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at ? at - 1 : last, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault(); session.show(STATES[to]);
  };
  return (
    <div class="tabs" role="tablist" aria-label="States" onKeyDown={move}>
      {STATES.map((s) => <button type="button" role="tab" key={s} id={`tab-${s}`} aria-selected={s === open} aria-controls={`card-${s}`} tabIndex={s === open ? 0 : -1} onClick={() => session.show(s)}><Glyph state={s} />{NAMES[s]}{session.warnings.get(s)?.some(isCounted) && <i class="dot" role="img" aria-label=", look at this" />}</button>)}
    </div>
  );
}

function Frozen({ session }: { session: Session }) {
  const { suspect } = session;
  return (
    <div class="alert" role="alert">
      <p><strong>{suspect ? `${NAMES[suspect]} froze, and that stopped all the views.` : 'A view froze, and that stopped all the views.'}</strong> Or your code is paused in the debugger.</p>
      <button type="button" onClick={() => session.reopen()}>{suspect && suspect !== 'original' ? `Reopen without ${NAMES[suspect]}` : 'Reopen board'}</button>
    </div>
  );
}

export function Board({ session, boxes, watch }: { session: Session; boxes: Map<State, HTMLElement>; watch: (redraw: () => void) => void }) {
  const [, redraw] = useState(0), [intro, setIntro] = useState(false);
  useEffect(() => {
    watch(() => redraw((n) => n + 1));
    void chrome.storage.local.get('introShown').then(({ introShown }) => { if (!introShown) { setIntro(true); void chrome.storage.local.set({ introShown: true }); } });
    const back = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector(':popover-open')) session.show(null); };
    addEventListener('keydown', back);
    return () => removeEventListener('keydown', back);
  }, []);

  // Keep the keyboard where the user is looking.
  const { open } = session, before = useRef<State | null>(null);
  useLayoutEffect(() => {
    if (open && open !== before.current) document.getElementById(`tab-${open}`)?.focus();
    if (!open && before.current) document.getElementById(`open-${before.current}`)?.focus();
    before.current = open;
  }, [open]);

  const requests = findRequests(session.answers, session.choices), done = session.phase === 'done';
  const nothingOn = done && !requests.some((r) => r.on);
  const warnings = (open && session.warnings.get(open)) || [];
  const note = open && noteFor(session, open), blocked = open ? session.views.get(open)?.blocked.map((b) => b.what) ?? [] : [];
  const gone = session.phase === 'stopped' && !session.views.size, section = session.place.steps.at(-1)?.name;
  return (
    <div id="board" class={open ? 'is-open' : ''}>
      <header class="top">
        {open
          ? <><button type="button" id="back" onClick={() => session.show(null)}><svg viewBox="0 0 7 12" aria-hidden="true"><path d="M6 1 1 6l5 5" /></svg>All six views</button><Tabs session={session} open={open} /></>
          : <><h1>PageStates</h1><span id="address">{session.site.host}{new URL(session.place.address).pathname}{section && <> › {section}</>}</span></>}
        <div class="tools">
          {session.phase !== 'stopped' && <p id="status" role="status">{progress(session)}</p>}
          {!open && <RequestChoices found={requests} choose={(n, v) => session.chooseRequest(n, v)} />}
          {!open && <button type="button" id="reload" disabled={!session.canReload} onClick={() => void session.reloadAll()}>Reload all</button>}
        </div>
      </header>
      {session.frozen && <Frozen session={session} />}
      {session.phase === 'stopped' && <div class="alert" role="alert"><p id="status"><strong>{session.problem}</strong></p><button type="button" onClick={() => void session.reloadAll()}>Try again</button></div>}
      {open && <div class="about"><p><strong>{MEANS[open]}.</strong> {note?.text}{note?.detail && <small>{/[.…]$/.test(note.text) ? ' ' : ' – '}{note.detail}</small>}</p>{!!warnings.length && <FullWarnings all={warnings} />}<Actions session={session} state={open} /></div>}
      {session.loginRanOut && <div class="alert" role="alert"><p><strong>{LOGIN_RAN_OUT}</strong> Load the views again to use a new login.</p></div>}
      {!open && nothingOn && <p class="notice" id="nothing">{requests.length ? ALL_OFF : NO_REQUESTS}</p>}
      {!open && session.isElsewhere && session.phase === 'done' && <p class="notice" id="elsewhere">{ELSEWHERE}</p>}
      {!open && intro && !gone && <p class="notice" id="intro">{INTRO}</p>}
      <p class="notice" id="note" hidden={!session.usesWorker || !!open}>{session.usesWorker ? WORKER : ''}</p>
      <main id="views" hidden={gone}>{STATES.map((s) => <Card key={s} session={session} state={s} boxes={boxes} dimmed={s !== 'original' && nothingOn} />)}</main>
      <footer class="base">
        <p>{session.isProtected ? 'Saving is blocked on this board.' : 'Saving is not blocked yet.'} Your data stays on this computer.</p>
        {blocked.length > 0 && <p id="blocked">Not sent from this view: {list(blocked)}</p>}
        <a id="feedback" href={feedbackLink(chrome.runtime.getManifest().version, navigator.userAgent)} target="_blank" rel="noreferrer">Send feedback</a>
      </footer>
    </div>
  );
}
