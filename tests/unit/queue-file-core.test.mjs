import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQueue } from '../../core/skills/queue/scripts/queue-file-core.mjs';

const feature = (name, extra = {}) => ({ name, products: ['calc'], source: `.workflow/incubations/${name}.md`, ...extra });
const text = (features, relief = null) => `${JSON.stringify({ features, relief }, null, 2)}\n`;
const detail = (t) => {
  const res = parseQueue(t);
  assert.equal(res.ok, false);
  return res.detail;
};

test('parseQueue reads no file as an empty queue', () => {
  assert.deepEqual(parseQueue(null), { ok: true, queue: { features: [], relief: null } });
});

test('parseQueue accepts a valid queue, also with CRLF', () => {
  const t = text([feature('export'), { name: 'dark', products: ['a', 'b'], focus: 'darker' }]);
  assert.equal(parseQueue(t).ok, true);
  assert.equal(parseQueue(t.replace(/\n/g, '\r\n')).ok, true);
});

test('parseQueue names the first fault', () => {
  assert.equal(detail('{\n<<<<<<< HEAD\n'), 'holds conflict markers');
  assert.equal(detail('{'), 'not valid JSON');
  assert.equal(detail('[]\n'), 'not a JSON object');
  assert.equal(detail(text([feature('a', { stage: 1 })])), 'unknown key features[0].stage');
  assert.equal(detail('{"features":[]}'), 'relief is missing');
  assert.equal(detail(text([{ name: 'a' }])), 'features[0].products is missing');
  assert.equal(detail(text([feature('A')])), 'features[0].name is not lowercase kebab-case');
  assert.equal(detail(text([feature('a', { products: [] })])), 'features[0].products is empty');
  assert.equal(detail(text([feature('a', { products: ['x', 'x'] })])), 'features[0].products[1] repeats x');
  assert.equal(detail(text([feature('a', { products: ['X'] })])), 'features[0].products[0] is not a Product slug');
  assert.equal(detail(text([feature('a', { focus: 'f' })])), 'features[0] needs exactly one of source or focus');
  assert.equal(detail(text([feature('a', { source: 'x.md' })])), 'features[0].source is not a path to an Incubation or a Session');
  assert.equal(detail(text([{ name: 'a', products: ['p'], focus: ' ' }])), 'features[0].focus is not one non-empty line');
  assert.equal(detail(text([feature('a'), feature('a')])), 'features[1].name repeats a');
  assert.equal(detail(`${JSON.stringify({ features: [], relief: null })}\n`), 'layout is not 2-space JSON with one line feed at the end');
});

test('parseQueue checks relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'bug', phases: 1 };
  assert.equal(parseQueue(text([], relief)).ok, true);
  assert.equal(detail(text([], { ...relief, route: 'urgent' })), 'relief.route is not defect or change');
  assert.equal(detail(text([], { ...relief, phases: 0 })), 'relief.phases is not an integer of 1 or more');
  assert.equal(detail(text([feature('fix')], relief)), 'relief.name repeats fix');
});

const raw = (root) => `${JSON.stringify(root, null, 2)}\n`;
const validRelief = { name: 'fix', product: 'calc', route: 'defect', focus: 'bug', phases: 1 };

test('parseQueue accepts kebab-case names with multi-character parts, and rejects others', () => {
  assert.equal(parseQueue(text([feature('export-all-now')])).ok, true);
  assert.equal(parseQueue(text([{ name: 'a', products: ['calc-core', 'b2'], focus: 'f' }])).ok, true);
  assert.equal(detail(text([feature('Ab')])), 'features[0].name is not lowercase kebab-case');
  assert.equal(detail(text([{ name: 'ab_', products: ['p'], focus: 'f' }])), 'features[0].name is not lowercase kebab-case');
  assert.equal(detail(text([{ name: 5, products: ['p'], focus: 'f' }])), 'features[0].name is not lowercase kebab-case');
  assert.equal(detail(text([{ name: ['a'], products: ['p'], focus: 'f' }])), 'features[0].name is not lowercase kebab-case');
  assert.equal(detail(text([{ name: 'a', products: ['Ab'], focus: 'f' }])), 'features[0].products[0] is not a Product slug');
  assert.equal(detail(text([{ name: 'a', products: ['ab_'], focus: 'f' }])), 'features[0].products[0] is not a Product slug');
  assert.equal(detail(text([{ name: 'a', products: [5], focus: 'f' }])), 'features[0].products[0] is not a Product slug');
  assert.equal(detail(text([{ name: 'a', products: [['calc']], focus: 'f' }])), 'features[0].products[0] is not a Product slug');
});

test('parseQueue accepts only a whole path to an Incubation or a Session as source', () => {
  const withSource = (source) => text([{ name: 'a', products: ['p'], source }]);
  assert.equal(parseQueue(withSource('.workflow/incubations/export-all.md')).ok, true);
  assert.equal(parseQueue(withSource('.workflow/sessions/context-2026-01-01-0900.md')).ok, true);
  const bad = 'features[0].source is not a path to an Incubation or a Session';
  assert.equal(detail(withSource('.workflow/incubations/a.md.bak')), bad);
  assert.equal(detail(withSource('x/.workflow/incubations/a.md')), bad);
  assert.equal(detail(withSource('.workflow/incubations/Export.md')), bad);
  assert.equal(detail(withSource('.workflow/incubations/a/b.md')), bad);
  assert.equal(detail(withSource('.workflow/sessions/a/b.md')), bad);
  assert.equal(detail(withSource('.workflow/sessions/a.md.bak')), bad);
  assert.equal(detail(withSource(['.workflow/incubations/a.md'])), bad);
});

test('parseQueue names a source or focus value that is not a line of text', () => {
  const bad = 'features[0].focus is not one non-empty line';
  assert.equal(detail(text([{ name: 'a', products: ['p'], focus: 5 }])), bad);
  assert.equal(detail(text([{ name: 'a', products: ['p'], focus: 'a\u0001b' }])), bad);
  assert.equal(detail(text([{ name: 'a', products: ['p'], focus: 'a\u2028b' }])), bad);
  assert.equal(detail(text([{ name: 'a', products: ['p'], focus: 'a\u007fb' }])), bad);
});

test('parseQueue reports non-object and non-array values', () => {
  assert.equal(detail(raw({ features: 'x', relief: null })), 'features is not an array');
  assert.equal(detail(raw({ features: [null], relief: null })), 'features[0] is not an object');
  assert.equal(detail(raw({ features: ['abc'], relief: null })), 'features[0] is not an object');
  assert.equal(detail(raw({ features: [feature('a'), 5], relief: null })), 'features[1] is not an object');
  assert.equal(detail(text([{ name: 'a', products: 'abc', focus: 'f' }])), 'features[0].products is not an array');
  assert.equal(detail(raw({ features: [], relief: 'x' })), 'relief is not an object');
  assert.equal(detail(raw({ features: [], relief: [] })), 'relief is not an object');
  assert.equal(detail(raw({ features: [], relief: 5 })), 'relief is not an object');
});

test('parseQueue names unknown and missing keys at the root and in relief', () => {
  assert.equal(detail(raw({ features: [], relief: null, extra: 1 })), 'unknown key extra');
  assert.equal(detail(raw({ features: [], relief: { ...validRelief, extra: 1 } })), 'unknown key relief.extra');
  assert.equal(detail(raw({ features: [feature('a')], relief: {} })), 'relief.name is missing');
  assert.equal(detail(raw({ features: [feature('a')], relief: { name: 'fix' } })), 'relief.product is missing');
  assert.equal(detail(raw({ features: [feature('a'), { name: 'b' }], relief: null })), 'features[1].products is missing');
  assert.equal(detail(raw({ features: [feature('a'), { products: ['p'], focus: 'f' }], relief: null })), 'features[1].name is missing');
});

test('parseQueue checks every feature and then relief', () => {
  assert.equal(detail(text([feature('a'), feature('B')])), 'features[1].name is not lowercase kebab-case');
  assert.equal(detail(text([feature('a')], { ...validRelief, name: 'A' })), 'relief.name is not lowercase kebab-case');
});

test('parseQueue checks the relief fields', () => {
  assert.equal(parseQueue(text([], { ...validRelief, route: 'change' })).ok, true);
  assert.equal(parseQueue(text([], { ...validRelief, phases: 3 })).ok, true);
  const product = 'relief.product is not a Product slug';
  assert.equal(detail(text([], { ...validRelief, product: 'X' })), product);
  assert.equal(detail(text([], { ...validRelief, product: 5 })), product);
  assert.equal(detail(text([], { ...validRelief, product: ['calc'] })), product);
  assert.equal(detail(text([], { ...validRelief, route: 5 })), 'relief.route is not defect or change');
  assert.equal(detail(text([], { ...validRelief, focus: ' ' })), 'relief.focus is not one non-empty line');
  assert.equal(detail(text([], { ...validRelief, phases: 1.5 })), 'relief.phases is not an integer of 1 or more');
});

test('parseQueue names each conflict marker', () => {
  const marker = 'holds conflict markers';
  assert.equal(detail('{\n<<<<<<< HEAD\n}'), marker);
  assert.equal(detail('{\n=======\n}'), marker);
  assert.equal(detail('{\n>>>>>>> branch\n}'), marker);
  assert.equal(detail('{\r\n>>>>>>> branch\r\n}'), marker);
});

test('parseQueue accepts an optional again of 1 or more on a Feature and on the Relief', () => {
  const relief = { name: 'fix', product: 'calc', route: 'defect', focus: 'x', phases: 1 };
  assert.equal(parseQueue(text([feature('a', { again: 1 })], { ...relief, again: 2 })).ok, true);
  for (const again of [0, -1, 1.5, '1', null]) {
    assert.equal(detail(text([feature('a', { again })])), 'features[0].again is not an integer of 1 or more');
    assert.equal(detail(text([], { ...relief, again })), 'relief.again is not an integer of 1 or more');
  }
});

test('parseQueue names again after the other value faults of an Entry', () => {
  assert.equal(detail(text([feature('a', { focus: 'f', again: 0 })])), 'features[0] needs exactly one of source or focus');
});
