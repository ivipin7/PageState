// One state: its name, the live page, and what there is to say about it.
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { State } from '../../core/states.ts';
import type { Session } from '../session.ts';
import { changedNothing, MEANS, NAMES, noteFor } from '../text.ts';
import { Glyph } from './Glyph.tsx';
import { Actions } from './Actions.tsx';
import { CardWarning } from './Warnings.tsx';

const WIDTH = 1280, HEIGHT = 800;

/** The place for a live page. A frame that moves in the document loads again, so this element always stays where it is. */
function Box({ state, full, boxes }: { state: State; full: boolean; boxes: Map<State, HTMLElement> }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { boxes.set(state, box.current!); }, []);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current!, scale = Math.min(1, el.clientWidth / WIDTH);
      if (!scale) return;
      el.style.setProperty('--scale', String(scale));
      el.style.setProperty('--height', `${full ? Math.round(el.clientHeight / scale) : HEIGHT}px`);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!); fit();
    return () => watch.disconnect();
  }, [full]);
  return <div class="box" ref={box} />;
}

export function Card({ session, state, boxes, dimmed }: { session: Session; state: State; boxes: Map<State, HTMLElement>; dimmed: boolean }) {
  const view = session.views.get(state), full = session.open === state, other = session.open !== null && !full;
  const note = noteFor(session, state), warnings = session.warnings.get(state) ?? [];
  const shown = view?.ready && !view.gone;
  // At full size, the note is already above the page.
  const waiting = (!full && note?.text) || (!view ? (note ? '' : 'Waiting for its turn') : view.gone ? '' : `Loading ${NAMES[state]}…`);
  return (
    <section id={`card-${state}`} class={`card${full ? ' full' : ''}${dimmed || (view && changedNothing(view)) ? ' dimmed' : ''}`} inert={other} role={full ? 'tabpanel' : undefined} aria-labelledby={full ? `tab-${state}` : `name-${state}`}>
      {!full && <header><Glyph state={state} /><h2 id={`name-${state}`}>{NAMES[state]}</h2><p>{MEANS[state]}</p></header>}
      <div class="stage">
        <Box state={state} full={full} boxes={boxes} />
        {!shown && <div class="wait"><Glyph state={state} /><p>{waiting}</p></div>}
        {!full && <button type="button" class="open" id={`open-${state}`} aria-label={`Open ${NAMES[state]} at full size`} onClick={() => session.show(state)} />}
      </div>
      {!full && <footer><Actions session={session} state={state} />{shown && (warnings.length ? <CardWarning all={warnings} /> : note && <p class="note" title={note.detail}>{note.text}</p>)}</footer>}
    </section>
  );
}
