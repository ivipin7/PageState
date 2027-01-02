import { expect, test } from 'vitest';
import type { State } from '../../src/core/states.ts';
import { findWarnings, isStillTrying, shared, type Look, type Looks, type PageError, type Seen } from '../../src/core/warnings.ts';

const MENU = ['Tea shop', 'Home', 'Orders', 'Customers', 'Settings', 'Help', 'Sign out'];
const ROWS = [['Meera Nair', 'Kochi', '₹640', 'Sent'], ['Daniel Costa', 'Lisbon', '₹480', 'Sent'], ['Aiko Tanaka', 'Osaka', '₹1850', 'Sent'], ['Farid Haddad', 'Amman', '₹320', 'Sent']];
const TEXTS = ROWS.flatMap((r) => r.slice(0, 2));
const look = (lines: string[], more: Partial<Seen> & { errors?: PageError[]; changed?: boolean } = {}): Look => ({ seen: { lines, drawn: 6, busy: [], wider: 0, path: '/orders', titles: [], chosen: [], ...more }, errors: more.errors ?? [], changed: more.changed ?? true });
const original = look([...MENU, 'Your orders', '4 orders', ...ROWS.flat()], { changed: false });
const slow = look([...MENU, 'Your orders', 'Loading orders…']);
const empty = look([...MENU, 'Your orders', '0 orders', 'You have no orders yet']);
const judge = (state: State, view: Look, others: Looks = {}, texts = TEXTS) => findWarnings(state, { original, slow, empty, ...others, [state]: view }, () => texts).map((w) => `${w.kind}: ${w.text}`);
const mistake = (how: PageError['how'], name = 'TypeError', text = "Cannot read properties of null (reading 'split')"): PageError => ({ how, name, text });
const HALF = ['Daniel Costa', 'Lisbon', 'Farid Haddad', 'Amman']; // what Missing data empties

test('pages that are made well get no warning', () => {
  expect(judge('empty', empty)).toEqual([]);
  expect(judge('slow', slow)).toEqual([]);
  expect(judge('error', look([...MENU, 'Your orders', 'Your orders did not load. Try again.']))).toEqual([]);
  expect(judge('error', look([...MENU, 'Your orders', 'Your orders did not load. Try again.']), { empty: look([...MENU, 'Your orders'], { changed: false }) })).toEqual([]);
  expect(judge('long', look([...MENU, 'Your orders', '4 orders', ...ROWS.flatMap(([a, b, c, d]) => [`${a} ${a} ${a}`, `${b} ${b} ${b}`, c, d])]))).toEqual([]);
  expect(judge('missing', look([...MENU, 'Your orders', '4 orders', ...ROWS.flatMap(([a, b, c, d], i) => (i % 2 ? ['No name', c, d] : [a, b, c, d]))]), {}, HALF)).toEqual([]);
  // Many zeros next to a clear message are not the same as an empty page.
  const zeros = ['0', '0', '0', '0', '0', '0', '0', '0'];
  expect(judge('error', look([...MENU, ...zeros, 'Something went wrong']), { empty: look([...MENU, ...zeros, 'No orders']) })).toEqual([]);
  // A sentence that Slow and Empty share is normal for a page without data.
  expect(judge('error', look([...MENU, 'Select an order', 'Your orders did not load. Try again.']), { slow: look([...MENU, 'Select an order']), empty: look([...MENU, 'Select an order']) })).toEqual([]);
  expect(judge('empty', look([...MENU, 'Select an order']), { slow: look([...MENU, 'Select an order']) })).toEqual([]);
});

test('nothing is said before Original is known, or when nothing was changed', () => {
  expect(findWarnings('error', { error: look([]) }, () => [])).toEqual([]);
  expect(judge('error', look([], { changed: false }))).toEqual([]);
  expect(findWarnings('original', { original: look([], { drawn: 0 }) }, () => [])).toEqual([]);
});

test('crashed: an error, and text that should have stayed is gone', () => {
  expect(judge('missing', look(['Tea shop'], { errors: [mistake('uncaught')] }), {}, HALF)).toEqual(["crashed: Crashed: Cannot read properties of null (reading 'split')"]);
  // Vue in development: a rejected promise, and the page never stops loading.
  expect(judge('missing', look(slow.seen.lines, { errors: [mistake('rejected')] }), {}, HALF)[0]).toMatch(/^crashed/);
  // The big menu is still there, but every row is gone.
  expect(judge('missing', look([...MENU, 'Your orders'], { errors: [mistake('uncaught')] }), {}, HALF)[0]).toMatch(/^crashed/);
  expect(judge('empty', look([], { drawn: 0, errors: [mistake('uncaught', 'Error', 'No first order')] }))).toEqual(['crashed: Crashed: No first order']);
  // Without an error it is not a crash.
  expect(judge('missing', look([...MENU, 'Your orders']), {}, HALF)).toEqual([]);
  // Original logs the same error, so this state did not cause it.
  expect(judge('missing', look(['Tea shop'], { errors: [mistake('uncaught')] }), { original: { ...original, errors: [mistake('uncaught')] } }, HALF)).toEqual([]);
});

test('an error screen is not called a crash', () => {
  expect(judge('missing', look(['Something went wrong', 'Reload the page'], { errors: [mistake('logged')] }), {}, HALF)).toEqual(["replaced: An error screen replaced the page: Cannot read properties of null (reading 'split')"]);
  const big = [...MENU, ...'abcdefghijklmnop'.split('').map((x) => `Menu item ${x}`)], around = (o: Look) => ({ ...o, seen: { ...o.seen, lines: [...big, ...o.seen.lines] } });
  expect(judge('missing', look([...big, 'Something went wrong here'], { errors: [mistake('logged')] }), { original: around(original), slow: around(slow) }, HALF)[0]).toMatch(/^replaced: An error screen replaced part of the page/);
});

test('an error that leaves the page in place is only named', () => {
  expect(judge('missing', look(original.seen.lines, { errors: [mistake('uncaught')] }), {}, HALF)).toEqual(["error: An error happened: Cannot read properties of null (reading 'split')"]);
  // A good page also logs a failed request.
  const failed = mistake('logged', 'AxiosError', 'Request failed with status code 500'), offline = mistake('rejected', 'TypeError', 'Failed to fetch');
  expect(judge('error', look([...MENU, 'Your orders did not load. Try again.'], { errors: [failed, offline] }))).toEqual([]);
  expect(judge('error', look([...MENU, 'Your orders did not load. Try again.'], { errors: [mistake('uncaught', 'Error', 'Hydration failed because the server rendered text didn’t match')] }))).toEqual([]);
});

test('server error that looks like another state', () => {
  expect(judge('error', look(slow.seen.lines))).toEqual(['same: Looks the same as Slow']);
  expect(judge('error', look(empty.seen.lines))).toEqual(['same: Looks the same as Empty']);
  expect(judge('error', look(original.seen.lines))).toEqual(['no-effect: Looks the same as Original']);
  // No words of their own: compare what is drawn.
  const wordless = { slow: look(MENU, { drawn: 7 }), empty: look([...MENU, 'No orders']) };
  expect(judge('error', look(MENU, { drawn: 7 }), wordless)).toEqual(['same: Looks the same as Slow']);
  expect(judge('error', look(MENU, { drawn: 0 }), { ...wordless, slow: look(MENU, { drawn: 9 }) })).toEqual([]);
});

test('one part of the page that belongs to another state', () => {
  // A small dashboard: one card says that it failed, the other one does not.
  const cards = { slow: look([...MENU, 'Loading orders…', 'Loading tags…']), empty: look([...MENU, 'No orders added', 'No tags found']) };
  expect(judge('error', look([...MENU, 'The tags did not load. Please try again.', 'No orders added']), cards)).toEqual(['says-empty: Says “No orders added”, like Empty']);
  expect(judge('error', look([...MENU, 'The orders did not load. Please try again.', 'Loading tags…']), cards)).toEqual(['waiting: Still says “Loading tags…”, like Slow']);
  expect(judge('empty', look([...MENU, 'No orders added', 'Loading tags…']), cards)).toEqual(['waiting: Still says “Loading tags…”, like Slow']);
  // A spinner without words.
  const spin = { slow: look(MENU, { busy: ['pulse', 'spin'] }), original: { ...original, seen: { ...original.seen, busy: ['pulse'] } } };
  expect(judge('error', look([...MENU, 'The orders did not load. Please try again.'], { busy: ['pulse', 'spin'] }), spin)).toEqual(['waiting: Still shows a loading animation, like Slow']);
  expect(judge('error', look([...MENU, 'The orders did not load. Please try again.'], { busy: ['pulse'] }), spin)).toEqual([]);
});

test('a line that is different every time, such as "Updated 3 seconds ago", says nothing about a state', () => {
  // Every way in which the four views that matter for Server error can show one of three times, or none.
  const STATES = ['original', 'slow', 'empty', 'error'] as const;
  const failed = look([...MENU, 'Your orders', 'Your orders did not load. Try again.']);
  const said = { failed: new Set<string>(), slow: new Set<string>(), empty: new Set<string>() };
  for (const time of [(n: number) => `Updated ${n} seconds ago`, (n: number) => `Last sync 19:42:0${n}`, (n: number) => `${n} visitors now`]) {
    for (let way = 0; way < 4 ** 4; way++) {
      const at = (o: Look, i: number): Look => { const n = Math.floor(way / 4 ** i) % 4; return n ? { ...o, seen: { ...o.seen, lines: [...o.seen.lines, time(n)] } } : o; };
      const warningsFor = (error: Look) => { const looks = Object.fromEntries([original, slow, empty, error].map((o, i) => [STATES[i], at(o, i)])) as Looks; return findWarnings('error', looks, () => TEXTS).map((w) => w.text).join(); };
      said.failed.add(warningsFor(failed)); said.slow.add(warningsFor(slow)); said.empty.add(warningsFor(empty));
    }
  }
  expect([...said.failed]).toEqual(['']);
  // What is really wrong is still found.
  expect([...said.slow].sort()).toEqual(['Looks the same as Slow', 'Still says “Loading orders…”, like Slow']);
  expect([...said.empty].sort()).toEqual(['Looks the same as Empty', 'Says “You have no orders yet”, like Empty']);
});

test('a page that waited too long in Slow did not crash', () => {
  const late = (how: PageError['how'], name = 'AxiosError', text = 'timeout of 60000ms exceeded') => ({ errors: [mistake(how, name, text)] });
  for (const lines of [slow.seen.lines, [...MENU, 'Your orders', 'This takes too long. Try again.'], ['Please wait']]) {
    for (const how of ['logged', 'rejected', 'uncaught'] as const) {
      expect(judge('slow', look(lines, late(how)))).toEqual([]);
      expect(judge('slow', look(lines, late(how, 'TimeoutError', 'signal timed out')))).toEqual([]);
      expect(judge('slow', look(lines, late(how, 'AbortError', 'signal is aborted without reason')))).toEqual([]);
    }
  }
  // What is really wrong is still found: a mistake in the code, and a page with nothing on it.
  for (const how of ['logged', 'rejected', 'uncaught'] as const) expect(judge('slow', look(['Tea shop'], { errors: [mistake(how)] }))[0]).toMatch(/^crashed: Crashed: Cannot read/);
  expect(judge('slow', look([], { drawn: 0, ...late('uncaught') }))).toEqual(['blank: Blank page']);
});

test('blank, sent away, too wide, and words from the code', () => {
  expect(judge('slow', look([], { drawn: 0 }))).toEqual(['blank: Blank page']);
  expect(judge('slow', look([], { drawn: 1 }))).toEqual([]); // a spinner
  // A short message is not a blank page, but a title with nothing under it nearly is.
  for (const [state, words] of [['slow', 'Loading...'], ['empty', 'No orders'], ['error', 'Network error']] as const) expect(judge(state, look([words], { drawn: 0 }))).toEqual([]);
  expect(judge('empty', look(['Tea shop'], { drawn: 0 }))).toEqual(['blank: Almost blank: only “Tea shop” is left']);
  expect(judge('error', look(['Sign in'], { path: '/login' }))).toEqual(['moved: Sent to another page: /login']);
  expect(judge('long', look(original.seen.lines, { wider: 240 }))).toEqual(['wide: Wider than the screen by 240 pixels']);
  expect(judge('long', look(original.seen.lines, { wider: 15 }))).toEqual([]); // only a scrollbar
  expect(judge('long', look(original.seen.lines, { wider: 240 }), { original: { ...original, seen: { ...original.seen, wider: 300 } } })).toEqual([]);
  const row = (text: string) => judge('missing', look([...original.seen.lines, text]), {}, HALF);
  expect(row('Hello null')).toEqual(['code-word: Shows the word “null”']);
  expect(row('₹NaN')).toEqual(['code-word: Shows the word “NaN”']);
  expect(row('Nullarbor annulled undefinedly')).toEqual([]);
});

test('shared words', () => {
  expect(shared(['Loading orders'], ['loading ORDERS'])).toBe(1);
  expect(shared(['0', '0', '0'], ['0'])).toBeCloseTo(1 / 3);
  expect(shared([], ['No orders'])).toBe(0);
  expect(shared(['தேநீர் கடை'], ['தேநீர் கடை'])).toBe(1);
});

test('an app that tries again has not given up', () => {
  // React Query waits 1, 2 and 4 seconds.
  expect(isStillTrying([0], 100)).toBe(false);
  expect(isStillTrying([0, 1000], 2900)).toBe(true);
  expect(isStillTrying([0, 1000, 3000], 6900)).toBe(true);
  expect(isStillTrying([0, 1000, 3000, 7000], 17_600)).toBe(false);
});

test('a view in another section than Original is only judged by itself', () => {
  const alone = (state: State, view: Look, others: Looks = {}) => findWarnings(state, { original, slow, empty, ...others, [state]: view }, () => TEXTS, true).map((w) => `${w.kind}: ${w.text}`);
  const settings = [...MENU, 'Settings', 'Change how the shop looks', 'You have no orders yet'];
  expect(judge('error', look(settings))).toEqual(['says-empty: Says “You have no orders yet”, like Empty']);
  expect(alone('error', look(settings))).toEqual([]);
  expect(alone('error', look(original.seen.lines))).toEqual([]);
  // A logged error and other words are no crash. An empty page with an error is one, and so is a word from the code.
  expect(alone('missing', look(settings, { errors: [mistake('logged', 'Error', 'Something small')] }))).toEqual([]);
  expect(alone('missing', look([], { drawn: 0, errors: [mistake('uncaught')] }))).toEqual(["crashed: Crashed: Cannot read properties of null (reading 'split')"]);
  expect(alone('missing', look([...settings, 'null']))).toEqual(['code-word: Shows the word “null”']);
});

test('an error from before the section opened is not said about the section', () => {
  expect(judge('missing', look(original.seen.lines, { errors: [mistake('uncaught')] }))).toEqual(["error: An error happened: Cannot read properties of null (reading 'split')"]);
  expect(judge('missing', look(original.seen.lines, { errors: [{ ...mistake('uncaught'), before: true }] }))).toEqual([]);
});

test('a few words are enough to tell two pages apart, also in a page with a lot of text', () => {
  const much = Array.from({ length: 80 }, (_, i) => `Line ${'abcdefghij'[i % 10]} about the many things that this shop has to tell you`);
  const big = { original: look([...much, 'Blue chair', 'Green lamp']), empty: look([...much, 'You have no orders yet']), slow: look([...much, 'Loading orders…']) };
  expect(judge('error', look([...much, 'You have no orders yet']), big)).toEqual(['same: Looks the same as Empty']);
  expect(judge('error', look([...much, 'The orders did not load']), big)).toEqual([]);
  expect(judge('error', look([...much, 'Blue chair', 'Green lamp']), big)).toEqual(['no-effect: Looks the same as Original']);
  // A clock is no difference.
  const clock = { ...big, original: look([...much, 'Blue chair', 'It is 12:30:05']) };
  expect(judge('error', look([...much, 'Blue chair', 'It is 12:30:09']), clock)).toEqual(['no-effect: Looks the same as Original']);
});
