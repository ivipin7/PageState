// What has to fit together before a new version goes to a store.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { feedbackLink } from '../../src/board/feedback.ts';

const read = (path: string) => readFileSync(path, 'utf8'), version = JSON.parse(read('src/manifest.json')).version as string;

test('every place names the same version, and the list of changes starts with it', () => {
  const lock = JSON.parse(read('package-lock.json'));
  expect([JSON.parse(read('package.json')).version, lock.version, lock.packages[''].version]).toEqual([version, version, version]);
  expect(/^## (.+)$/m.exec(read('CHANGELOG.md'))?.[1]).toBe(version);
});

test('the feedback link fills in the versions, in a form that exists', () => {
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  const filled = (agent: string) => new URL(feedbackLink('1.2.3', agent)).searchParams.get('version');
  expect(filled(windows)).toBe('PageStates 1.2.3, Chrome 143, Windows');
  expect(filled(`${windows} Edg/144.0.0.0`)).toBe('PageStates 1.2.3, Edge 144, Windows');
  expect(filled('something else')).toBe('PageStates 1.2.3');
  const form = `.github/ISSUE_TEMPLATE/${new URL(feedbackLink('1.2.3', windows)).searchParams.get('template')}`;
  expect(existsSync(form)).toBe(true);
  expect(read(form)).toMatch(/^ {4}id: version$/m);
});
