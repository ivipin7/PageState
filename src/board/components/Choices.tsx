// The two lists with switches: which requests to simulate, and which fields may be changed.
import type { ComponentChildren } from 'preact';
import type { Found } from '../found.ts';
import type { FieldState } from '../session.ts';

function Switch({ label, note, on, change }: { label: string; note?: string | null; on: boolean; change: (on: boolean) => void }) {
  return (
    <label class="switch">
      <span><code>{label}</code>{note && <small>{note}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => change(e.currentTarget.checked)} />
    </label>
  );
}
function Popup({ id, button, title, help, children }: { id: string; button: string; title: string; help: string; children: ComponentChildren }) {
  return (
    <div class="popup" id={`${id}-anchor`}>
      <button type="button" popovertarget={id}>{button}</button>
      <div id={id} popover="auto" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p>{help}</p>
        {children}
      </div>
    </div>
  );
}

export function RequestChoices({ found, choose }: { found: Found[]; choose: (name: string, on: boolean) => void }) {
  const on = found.filter((f) => f.on).length;
  return (
    <Popup id="requests" button={`Choose requests (${on} of ${found.length})`} title="Choose requests" help="A request that is switched off gets its normal answer in every view.">
      {found.length ? found.map((f) => <Switch key={f.name} label={f.name} note={f.why && `Off at the start: ${f.why.toLowerCase()}`} on={f.on} change={(v) => choose(f.name, v)} />) : <p>No data requests found yet.</p>}
    </Popup>
  );
}
const FIELDS: Record<FieldState, { id: string; title: string; help: string }> = {
  missing: { id: 'fields', title: 'Emptied fields', help: 'Switch a field off if it always has a value in real life.' },
  long: { id: 'long-fields', title: 'Longer fields', help: 'Switch a field off if its text is never long in real life.' },
};
export function FieldChoices({ state, fields, choose }: { state: FieldState; fields: { field: string; on: boolean }[]; choose: (field: string, on: boolean) => void }) {
  if (!fields.length) return null;
  const { id, title, help } = FIELDS[state];
  return (
    <Popup id={id} button={`${title} (${fields.filter((f) => f.on).length})`} title={title} help={help}>
      {fields.map((f) => <Switch key={f.field} label={f.field} on={f.on} change={(v) => choose(f.field, v)} />)}
    </Popup>
  );
}
