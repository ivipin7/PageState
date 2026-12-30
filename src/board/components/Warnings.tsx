// What stood out in a view: short under a small view, and with the reason above a full-size one.
import type { Warning } from '../../core/warnings.ts';
import { isCounted } from '../text.ts';

function Sign({ warning }: { warning: Warning }) {
  if (!isCounted(warning)) return null;
  return <svg class="sign" viewBox="0 0 16 16" role="img" aria-label="Look at this:"><circle cx="8" cy="8" r="8" /><path d="M8 4v5M8 12v.01" /></svg>;
}

export function CardWarning({ all }: { all: readonly Warning[] }) {
  const [first, ...more] = all;
  return <p class="note warning" title={all.map((w) => `${w.text}. ${w.why}`).join('\n')}><Sign warning={first} />{first.text}{more.length > 0 && <span class="more"> and {more.length} more</span>}</p>;
}
export function FullWarnings({ all }: { all: readonly Warning[] }) {
  return <ul class="warnings">{all.map((w) => <li key={w.kind}><Sign warning={w} /><strong>{w.text}.</strong> {w.why}</li>)}</ul>;
}
