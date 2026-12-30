// One small page for each state. The part that differs from a normal page is drawn in the accent colour.
import type { State } from '../../core/states.ts';

const MARKS: Record<State, preact.JSX.Element> = {
  original: <path class="ink" d="M5 5.5h12M5 9h12M5 12.5h8" />,
  empty: <path class="accent" d="M9 9h4" />,
  slow: <path class="accent dots" d="M7 9h.01M11 9h.01M15 9h.01" />,
  error: <path class="accent" d="m8.5 6.5 5 5m0-5-5 5" />,
  long: <><path class="ink" d="M5 5.5h12M5 12.5h8" /><path class="accent" d="M5 9h18" /></>,
  missing: <><path class="ink" d="M5 5.5h12M5 12.5h8" /><path class="accent gaps" d="M5 9h12" /></>,
};
export const Glyph = ({ state }: { state: State }) => (
  <svg class="glyph" viewBox="0 0 24 18" aria-hidden="true"><rect x="1" y="1" width="20" height="16" rx="2" />{MARKS[state]}</svg>
);
