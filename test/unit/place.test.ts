import { expect, test } from 'vitest';
import { isCloser, isElsewhere, isSame, isThere, type Sight } from '../../src/core/place.ts';

const MUCH = Array.from({ length: 60 }, (_, i) => `Text ${'abcdefgh'[i % 8]} that every section of this app has below its title`);
const at = (title: string, more: string[] = [], chosen: string[] = []): Sight => ({ lines: [title, ...MUCH, ...more], titles: [title], chosen });

test('the same section, whatever its numbers say', () => {
  expect(isSame(at('Team', ['It is 12:30']), at('Team', ['It is 12:31']))).toBe(true);
  expect(isSame(at('Team'), at('Settings'))).toBe(false);
  expect(isSame(at('Team', [], ['Popular 3']), at('Team', [], ['Popular 4']))).toBe(true);
  expect(isSame(at('Team', [], ['Popular']), at('Team', [], ['Recent']))).toBe(false);
});

test('a click counts when it closes a part of the gap, also a small gap', () => {
  expect(isCloser(0.53, 0.5)).toBe(true); expect(isCloser(0.51, 0.5)).toBe(false);
  expect(isCloser(1, 0.99)).toBe(true); expect(isCloser(0.991, 0.99)).toBe(false); expect(isCloser(0.9, 0.99)).toBe(false); expect(isCloser(1, 1)).toBe(false);
  expect(isThere(0.95, 0.5)).toBe(true); expect(isThere(0.89, 0.1)).toBe(false);
  expect(isThere(0.995, 0.98)).toBe(false); // such as a panel that opened in the wrong section
});

test('somewhere else: another title or another chosen tab, but not live text', () => {
  expect(isElsewhere(at('Team'), at('Settings'))).toBe(true);
  expect(isElsewhere(at('Team', ['Settings']), at('Settings', ['Team']))).toBe(true); // a menu names every section
  expect(isElsewhere(at('Team', [], ['Popular']), at('Team', [], ['Recent']))).toBe(true);
  expect(isElsewhere(at('Team', ['Mira is typing']), at('Team', ['Jon wrote a minute ago']))).toBe(false);
  expect(isElsewhere(at('3 orders'), at('4 orders'))).toBe(false);
  expect(isElsewhere({ lines: [], titles: [], chosen: [] }, at('Team'))).toBe(false); // nothing is known about the tab
  expect(isElsewhere({ lines: ['Something else'], titles: [], chosen: [] }, at('Team'))).toBe(true);
});
