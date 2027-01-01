// One state: its name, the live page, and what there is to say about it.
import type { RefObject } from 'preact';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { State } from '../../core/states.ts';
import type { Session } from '../session.ts';
import { changedNothing, MEANS, NAMES, noteFor } from '../text.ts';
import { Glyph } from './Glyph.tsx';
import { Actions } from './Actions.tsx';
import { CardWarning } from './Warnings.tsx';

const WIDTH = 1280, HEIGHT = 800, SETTLE = 500;

/**
 * After a page changes its scale, the browser waits a moment for it. If the board draws something else in that time, such as
 * the outline of the next button, the browser can forget where the pages are now. Clicks then go to where they were before,
 * until something moves. So the page moves by a hair in every picture while the wait lasts: each picture then says it again.
 */
function settler(box: RefObject<HTMLElement | null>) {
  let until = 0, hair = false;
  const step = () => {
    const isOver = performance.now() >= until;
    hair = !hair && !isOver;
    box.current!.style.setProperty('--hair', hair ? '.01px' : '0px');
    if (isOver) until = 0; else requestAnimationFrame(step);
  };
  return () => { const isMoving = until > 0; until = performance.now() + SETTLE; if (!isMoving) step(); };
}

/** The place for a live page. A frame that moves in the document loads again, so this element always stays where it is. */
function Box({ state, full, boxes }: { state: State; full: boolean; boxes: Map<State, HTMLElement> }) {
  const box = useRef<HTMLDivElement>(null), settle = useMemo(() => settler(box), []);
  useLayoutEffect(() => { boxes.set(state, box.current!); }, []);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current!, scale = Math.min(1, el.clientWidth / WIDTH);
      if (!scale) return;
      el.style.setProperty('--scale', String(scale));
      el.style.setProperty('--height', `${full ? Math.round(el.clientHeight / scale) : HEIGHT}px`);
      settle();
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
    <section id={`card-${state}`} class={`card${full ? ' full' : ''}${dimmed || (view && changedNothing(session, view)) ? ' dimmed' : ''}`} inert={other} role={full ? 'tabpanel' : undefined} aria-labelledby={full ? `tab-${state}` : `name-${state}`}>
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
