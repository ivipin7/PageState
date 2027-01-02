// What you can do with one state. The same buttons are under a small view and above a full-size one.
import type { State } from '../../core/states.ts';
import { findFields } from '../found.ts';
import type { Session } from '../session.ts';
import { noteFor } from '../text.ts';
import { FieldChoices } from './Choices.tsx';

export function Actions({ session, state }: { session: Session; state: State }) {
  return <>{session.canBring(state) && <button type="button" class="bring" onClick={() => void session.bring(state)}>Bring the other views here</button>}<Own session={session} state={state} /></>;
}
function Own({ session, state }: { session: Session; state: State }) {
  const view = session.views.get(state), fix = noteFor(session, state)?.fix;
  if (fix === 'bring-back') return <button type="button" onClick={() => session.bringBack(state)}>Load it anyway</button>;
  if (fix === 'reload') return <button type="button" onClick={() => session.reload(state)}>Reload view</button>;
  // When no request waits, there is nothing to finish.
  if (state === 'slow' && view?.ready && (view.released || !view.quiet || view.changed.size)) return view.released
    ? <button type="button" onClick={() => session.reload('slow')}>Make it slow again</button>
    : <button type="button" id="finish" onClick={() => session.letItFinish()}>Let it finish</button>;
  if ((state === 'missing' || state === 'long') && view?.ready && (session.open === null || session.open === state)) return <FieldChoices state={state} fields={findFields(session.answers, session.choices, state)} choose={(f, v) => session.chooseField(state, f, v)} />;
  return null;
}
