import { expect, test } from 'vitest';
import { changeAnswer, holdsPageData, LONG_WORD } from '../../src/core/states.ts';
import { isReadable } from '../../src/core/fields.ts';

const orders = { data: [
  { id: 'a1', title: 'Blue mug', status: 'paid', url: '/orders/1', created: '2026-12-30', code: 'ORD-1042', seller: { city: 'Erode' } },
  { id: 'a2', title: 'Desk lamp', status: 'paid', url: '/orders/2', created: '2026-12-29', code: 'ORD-1043', seller: { city: 'Salem' } },
], total: 2, page: 1 };

test('empty: lists and their totals', () => {
  expect(changeAnswer('empty', orders)).toMatchObject({ json: { data: [], total: 0, page: 1 }, fields: ['data'] });
  expect(changeAnswer('empty', [1, 2])).toMatchObject({ json: [], fields: ['[]'] });
  expect(changeAnswer('empty', { data: [1], meta: { totalCount: 9, page: 2 } }).json).toEqual({ data: [], meta: { totalCount: 0, page: 2 } });
});
test('empty: says when there is nothing to change', () => {
  expect(changeAnswer('empty', { name: 'Ann', total: 3 })).toMatchObject({ json: { name: 'Ann', total: 3 }, fields: [] });
  expect(changeAnswer('empty', { data: [] }).fields).toEqual([]);
});
test('missing: every second row, and nothing but readable text', () => {
  const { json, fields } = changeAnswer('missing', orders) as any;
  expect(json.data[0]).toEqual(orders.data[0]);
  expect(json.data[1]).toEqual({ ...orders.data[1], title: null, seller: { city: null } });
  expect(fields).toEqual(['data[].title', 'data[].seller.city']);
});
test('missing: one row, or no list, loses all its text', () => {
  expect(changeAnswer('missing', [{ title: 'Blue mug' }]).json).toEqual([{ title: null }]);
  expect(changeAnswer('missing', { name: 'Ann', tags2: ['Red', 'Blue'] }).json).toEqual({ name: null, tags2: ['Red', null] });
  expect(changeAnswer('missing', [{ items: [{ name: 'A mug' }, { name: 'A lamp' }] }]).json).toEqual([{ items: [{ name: null }, { name: null }] }]);
});
test('missing: a field that is switched off stays', () => {
  expect(changeAnswer('missing', { title: 'Mug', city: 'Erode' }, ['title'])).toMatchObject({ json: { title: 'Mug', city: null }, fields: ['city'] });
});
test('long: three times and one long word, in every row', () => {
  const { json } = changeAnswer('long', orders) as any;
  expect(json.data[0].title).toBe(`Blue mug Blue mug Blue mug ${LONG_WORD}`);
  expect(json.data[1].seller.city).toContain('Salem Salem Salem');
  expect(LONG_WORD).toHaveLength(40);
});
test('the recorded answer itself is never changed', () => {
  const before = JSON.stringify(orders);
  for (const s of ['empty', 'long', 'missing'] as const) changeAnswer(s, orders);
  expect(JSON.stringify(orders)).toBe(before);
});
test.each([
  ['title', 'Blue mug', true], ['city', 'Erode', true], ['description', 'Order 66 shipped', true], ['name', 'சென்னை', true],
  ['id', 'abc', false], ['userId', 'abc', false], ['user_id', 'abc', false], ['__typename', 'Order', false], ['status', 'paid', false],
  ['link', 'https://a.b/c', false], ['photo', '/img/a.png', false], ['mail', 'mailto:a@b.c', false], ['when', '2026-12-30T10:00:00Z', false], ['when', '30/12/2026', false],
  ['paint', '#ff00aa', false], ['ref', 'ORD-1042', false], ['currency', 'INR', false], ['step', 'IN_PROGRESS', false], ['slot', 'morning', false], ['step', 'in_progress', false], ['shift', 'half-day', false], ['mode', 'darkBlue', false], ['slot', 'every morning', true], ['city', 'chennai', false], ['count', 3, false], ['note', '', false], ['note', '---', false],
  // Text that starts with a label is still text.
  ['title', 'Note: call the customer', true], ['title', 'Error: printer is empty', true], ['link', 'urn:isbn:x', false],
  // Dates and times in words.
  ['due', 'Jan 5, 2026', false], ['due', '5 January 2026', false], ['due', 'March 2026', false], ['due', 'Mon, 05 Jan 2026 10:00:00 GMT', false], ['due', 'Mon Jan 05 2026 10:00:00 GMT+0530 (India Standard Time)', false], ['due', 'Sept. 3rd', false], ['time', '10:30 AM', false], ['time', '9 pm', false],
  ['title', 'May 5 people come', true], ['title', 'March sales', true], ['name', 'Mark 5', true], ['name', 'June Carter', true], ['name', 'Marcus 12', true],
  // One of a few fixed values.
  ['priority', 'High', false], ['userRole', 'Admin', false], ['order_state', 'Open', false], ['step', 'InProgress', false], ['priority', 'As soon as possible', true], ['estate', 'Greenfield', true], ['sealevel', 'Low', true], ['city', 'Erode', true], ['name', 'High', true],
])('readable: %s = %s is %s', (name, value, expected) => expect(isReadable(name, value)).toBe(expected));

test.each([
  ['{"ok":true}', false], ['{"status":"success","id":"a1"}', false], ['', false], [null, false], ['thanks', false], ['{"orders":[]}', false],
  ['[{"id":1}]', true], ['{"data":{"title":"Blue mug"}}', true],
])('an answer with something to show: %s is %s', (text, expected) => expect(holdsPageData(text)).toBe(expected));
