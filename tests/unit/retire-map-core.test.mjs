import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRow, withoutProduct } from '../../core/skills/retire-product/scripts/retire-map-core.mjs';

const MAP = { calc: ['src/', 'src/shared/a.mjs'], ledger: ['src/ledger/', 'src/shared/a.mjs'], tax: ['src/tax/'] };

test('mapRow gives a row when the map has the outgoing key', () => {
  assert.deepEqual(mapRow({ map: MAP, slug: 'ledger', targets: ['calc', 'tax'], remaining: 2 }), {
    slug: 'ledger',
    targets: ['calc', 'tax'],
    deleted: false,
  });
});

test('mapRow gives no row without the outgoing key and with two or more Products left', () => {
  assert.equal(mapRow({ map: { calc: ['src/'] }, slug: 'ledger', targets: [], remaining: 2 }), null);
});

test('mapRow gives a deleted row when fewer than two Products remain, with or without the key', () => {
  assert.deepEqual(mapRow({ map: { calc: ['src/'] }, slug: 'ledger', targets: [], remaining: 1 }), {
    slug: 'ledger',
    targets: [],
    deleted: true,
  });
  assert.equal(mapRow({ map: {}, slug: 'ledger', targets: [], remaining: 0 }).deleted, true);
});

test('withoutProduct gives each outgoing path to every target once and drops the outgoing key', () => {
  assert.deepEqual(withoutProduct(MAP, 'ledger', ['calc', 'tax'], false), {
    calc: ['src/', 'src/shared/a.mjs', 'src/ledger/'],
    tax: ['src/tax/', 'src/ledger/', 'src/shared/a.mjs'],
  });
});

test('withoutProduct creates a key for a target that has none', () => {
  assert.deepEqual(withoutProduct({ ledger: ['src/ledger/'], calc: ['src/'] }, 'ledger', ['tax'], false), {
    calc: ['src/'],
    tax: ['src/ledger/'],
  });
});

test('withoutProduct with no targets only removes the outgoing key', () => {
  assert.deepEqual(withoutProduct(MAP, 'ledger', [], false), { calc: MAP.calc, tax: MAP.tax });
});

test('withoutProduct treats paths differing in letter case as the same only when ignoring case', () => {
  const map = { calc: ['Src/Ledger/'], ledger: ['src/ledger/'] };
  assert.deepEqual(withoutProduct(map, 'ledger', ['calc'], true), { calc: ['Src/Ledger/'] });
  assert.deepEqual(withoutProduct(map, 'ledger', ['calc'], false), {
    calc: ['Src/Ledger/', 'src/ledger/'],
  });
});

test('withoutProduct gives a target no key when the outgoing Product has no paths to pass on', () => {
  assert.deepEqual(withoutProduct({ calc: ['src/'] }, 'ledger', ['tax'], false), { calc: ['src/'] });
  assert.deepEqual(withoutProduct({ calc: ['src/'], ledger: [] }, 'ledger', ['tax'], false), { calc: ['src/'] });
});

test('withoutProduct lists a path once when the outgoing Product repeats it', () => {
  assert.deepEqual(withoutProduct({ ledger: ['a.mjs', 'a.mjs', 'A.mjs'] }, 'ledger', ['calc'], true), {
    calc: ['a.mjs'],
  });
});
