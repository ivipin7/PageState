// Warnings in sections: real problems are found there, and views in different sections are not compared.
import { expect, test } from 'vitest';
import { warnings } from './harness.ts';
import { clickAt, heads, setUp, SETTINGS } from './sections.ts';

const t = setUp();

test.each([['empty', { error: ['Looks the same as Empty'] }], ['null', { missing: ['Shows the word “null”'] }], ['crash', { missing: ["Crashed: Cannot read properties of null (reading 'trim')"] }]])('a real problem in a section is found: %s', async (bug, expected) => {
  const { board } = await t.after(`/?bug=${bug}`, 'Settings');
  expect(await heads(board)).toEqual(['Settings']);
  const found = await warnings(board);
  expect(Object.fromEntries(Object.entries(found).map(([s, all]) => [s, all.sort()]))).toEqual(expected);
});

test('by hand, one view after the other: nothing wrong is said on the way, and a real problem is found at the end', async () => {
  const { board } = await t.after('/?bug=empty');
  expect(await warnings(board)).toEqual({});
  for (const s of ['error', 'empty', 'slow', 'original', 'long', 'missing'] as const) {
    await clickAt(board, s, SETTINGS);
    const found = await warnings(board);
    expect(Object.keys(found).filter((k) => k !== 'error'), `after ${s}`).toEqual([]);
    for (const w of found.error ?? []) expect(w, `after ${s}`).toMatch(/^Looks the same as /);
  }
  expect(await warnings(board)).toEqual({ error: ['Looks the same as Empty'] });
});
