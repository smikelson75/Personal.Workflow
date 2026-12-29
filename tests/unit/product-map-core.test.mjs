import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  covers,
  draftMap,
  entriesOf,
  expandFiles,
  formatMap,
  lists,
  mapChanges,
  noOwnerLines,
  ownersOf,
  parseMap,
  validEntries,
} from '../../core/skills/work-planner/scripts/product-map-core.mjs';

const oracles = [
  { slug: 'calc', paths: ['tests/calc'] },
  { slug: 'ledger', paths: ['tests/ledger/', 'tests/calc/shared.mjs'] },
];
const context = { slugs: ['calc', 'ledger'], oracles, ignoreCase: false };
const text = (products) => JSON.stringify({ products });
const detail = (source, extra = {}) => {
  const res = parseMap(source, { ...context, ...extra });
  assert.equal(res.map, undefined, source);
  return res.detail;
};

test('covers takes a path with a trailing slash as a folder and any other as one file', () => {
  assert.equal(covers('src/', 'src/a/b.mjs', false), true);
  assert.equal(covers('src/', 'src', false), false);
  assert.equal(covers('src', 'src/a.mjs', false), false);
  assert.equal(covers('src/a.mjs', 'src/a.mjs', false), true);
  assert.equal(covers('SRC/', 'src/a.mjs', true), true);
  assert.equal(covers('SRC/', 'src/a.mjs', false), false);
});

test('parseMap returns a valid map, with empty arrays, repeats, and a folder above an Oracle', () => {
  const products = { calc: ['tests/', 'src/[id]/{a}.mjs', 'x.mjs', 'x.mjs'], ledger: [] };
  assert.deepEqual(parseMap(text(products), context), { map: products });
  assert.deepEqual(parseMap(text({}), context), { map: {} });
});

test('parseMap names the faults of the root', () => {
  assert.equal(detail('{'), 'not valid JSON');
  assert.equal(detail('[]'), 'not a JSON object');
  assert.equal(detail('null'), 'not a JSON object');
  assert.equal(detail('{"other":1}'), 'unknown key "other"');
  assert.equal(detail('{}'), '"products" is missing or not an object');
  assert.equal(detail('{"products":[]}'), '"products" is missing or not an object');
});

test('parseMap names the first fault in file order, with the slug and the entry', () => {
  assert.equal(detail(text({ ghost: 1, calc: 1 })), '"ghost" has no spec');
  assert.equal(detail(text({ calc: 'src/', ghost: [] })), 'the value of "calc" is not an array');
  assert.equal(detail(text({ calc: ['ok', '/a\\b', '..'] })), '"calc" entry "/a\\\\b" holds a backslash');
});

test('parseMap rejects each broken entry', () => {
  const cases = [
    [1, 'is not a non-empty text'],
    ['', 'is not a non-empty text'],
    ['/a', 'is absolute'],
    ['c:a', 'is absolute'],
    ['a//b', 'holds an empty, ".", or ".." segment'],
    ['a//', 'holds an empty, ".", or ".." segment'],
    ['./a', 'holds an empty, ".", or ".." segment'],
    ['a/..', 'holds an empty, ".", or ".." segment'],
    ['a?.mjs', 'is a glob'],
    ['.workflow/', 'is inside .workflow/'],
    ['tests/calc/', 'is inside the Oracle of the Plan "calc"'],
    ['tests/ledger', 'is inside the Oracle of the Plan "ledger"'],
  ];
  for (const [entry, fault] of cases) {
    assert.equal(detail(text({ calc: [entry] })), `"calc" entry ${JSON.stringify(entry)} ${fault}`);
  }
});

test('parseMap folds case for .workflow and the Oracles only when asked', () => {
  const source = text({ calc: ['Tests/Calc/a.mjs'] });
  assert.equal(parseMap(source, context).detail, undefined);
  assert.match(detail(source, { ignoreCase: true }), /inside the Oracle/);
  assert.match(detail(text({ calc: ['.Workflow/a'] }), { ignoreCase: true }), /inside \.workflow/);
});

test('ownersOf lets every Oracle that holds a path decide before the map', () => {
  const map = { calc: ['tests/ledger/a.mjs'] };
  assert.deepEqual(ownersOf('tests/ledger/a.mjs', { ...context, map }), ['ledger']);
  assert.deepEqual(ownersOf('tests/calc/shared.mjs', { ...context, map }), ['calc', 'ledger']);
});

test('ownersOf reads a path with either separator and a leading ./', () => {
  const map = { calc: ['src/'] };
  assert.deepEqual(ownersOf('./src\\a.mjs', { ...context, map }), ['calc']);
  assert.deepEqual(ownersOf('lib/a.mjs', { ...context, map }), []);
});

test('formatMap sorts slugs and paths by code unit and ends with one newline', () => {
  const map = { ledger: ['b', 'a', 'B'], calc: [] };
  assert.equal(
    formatMap(map),
    '{\n  "products": {\n    "calc": [],\n    "ledger": [\n      "B",\n      "a",\n      "b"\n    ]\n  }\n}\n',
  );
  assert.deepEqual(map.ledger, ['b', 'a', 'B']);
});

const card = (slug, fields) => ({ slug, kind: 'build', files: [], created: [], deleted: [], ...fields });
const draft = (cards, tracked, extra = {}) => draftMap({ ...context, cards, tracked, ...extra });

test('validEntries keeps the entries with no fault of the slugs with a spec', () => {
  const source = text({ calc: ['src/', '../other/'], ghost: ['a'], ledger: ['.workflow/'] });
  assert.deepEqual(validEntries(source, context), { calc: ['src/'] });
  assert.equal(validEntries(text({ calc: ['/a'] }), context), null);
  assert.equal(validEntries('{', context), null);
  assert.equal(validEntries('{"products":[]}', context), null);
});

test('expandFiles replaces a glob by the tracked files it matches and keeps other paths', () => {
  const tracked = ['src/a.mjs', 'src/b/c.mjs'];
  assert.deepEqual(expandFiles(['src/*.mjs', 'new.mjs'], tracked, false), ['src/a.mjs', 'new.mjs']);
  assert.deepEqual(expandFiles(['SRC/**'], tracked, true), tracked);
});

test('draftMap gives a file to its creators before its editors', () => {
  const cards = [card('calc', { files: ['a.mjs'], created: ['a.mjs'] }), card('ledger', { files: ['a.mjs', 'b.mjs'] })];
  assert.deepEqual(draft(cards, ['a.mjs', 'b.mjs', 'c.mjs']), { calc: ['a.mjs'], ledger: ['b.mjs'] });
});

test('draftMap leaves out other Card kinds, unknown slugs, .workflow/, and Oracle files', () => {
  const files = ['a.mjs', '.workflow/x.md', 'tests/calc/t.mjs'];
  const cards = [card('calc', { kind: 'verify', files }), card('ghost', { files })];
  assert.deepEqual(draft(cards, files), {});
  assert.deepEqual(draft([card('calc', { files })], files), { calc: ['a.mjs'] });
});

test('draftMap folds the highest folder with 2 or more files of the same owners, never the root', () => {
  const tracked = ['a/b/one.mjs', 'a/b/two.mjs', 'mixed/one.mjs', 'mixed/none.mjs', 'top.mjs', 'also.mjs'];
  const cards = [card('calc', { files: tracked.filter((path) => path !== 'mixed/none.mjs') })];
  assert.deepEqual(draft(cards, tracked), { calc: ['a/', 'mixed/one.mjs', 'top.mjs', 'also.mjs'] });
});

test('draftMap matches the paths of Cards in either letter case only when asked', () => {
  const cards = [card('calc', { files: ['SRC/A.mjs'] })];
  assert.deepEqual(draft(cards, ['src/a.mjs'], { ignoreCase: true }), { calc: ['src/a.mjs'] });
  assert.deepEqual(draft(cards, ['src/a.mjs']), {});
});

test('mapChanges lists additions before removals, each in the order of formatMap', () => {
  const before = { ledger: ['z', 'y'], calc: ['Old'] };
  const after = { ledger: ['b'], calc: ['c', 'old'] };
  assert.deepEqual(mapChanges(before, after, true), [
    'add calc c',
    'add ledger b',
    'remove ledger y',
    'remove ledger z',
  ]);
  assert.deepEqual(mapChanges(before, before, false), []);
  assert.deepEqual(entriesOf({ calc: ['b', 'a'] }), [
    { slug: 'calc', path: 'a' },
    { slug: 'calc', path: 'b' },
  ]);
  assert.equal(lists(before, { slug: 'calc', path: 'old' }, false), false);
  assert.equal(lists(before, { slug: 'ghost', path: 'z' }, false), false);
});

test('noOwnerLines lists each file once, under the first Card that names it', () => {
  const cards = [
    { id: 'S01', files: ['lib/a', 'src/x'] },
    { id: 'S02', files: ['LIB/A', '.workflow/n'] },
  ];
  assert.deepEqual(noOwnerLines(cards, { ...context, ignoreCase: true, map: { calc: ['src/'] } }), [
    '  - No owner: lib/a - S01',
    '  - No owner: .workflow/n - S02',
  ]);
});

const oraclesFor = (...paths) => [{ slug: 'calc', paths }];
const owned = (path, ...paths) => ownersOf(path, { ...context, map: {}, oracles: oraclesFor(...paths) });

test('an Oracle path loses only its leading ./ and its trailing slashes', () => {
  assert.deepEqual(owned('tests/a.mjs', './tests'), ['calc']);
  assert.deepEqual(owned('v1./a.mjs', 'v1./a.mjs'), ['calc']);
  assert.deepEqual(owned('tests/a.mjs', 'tests//'), ['calc']);
});

test('ownersOf strips every leading ./ of a path and nothing further in', () => {
  const map = { calc: ['src/', 'v1./a.mjs'] };
  for (const path of ['././src/a.mjs', './/src/a.mjs', 'v1./a.mjs']) {
    assert.deepEqual(ownersOf(path, { ...context, map }), ['calc'], path);
  }
});

test('ownersOf gives owners in code-unit order, from the Oracles and from the map', () => {
  const reversed = [
    { slug: 'ledger', paths: ['t/'] },
    { slug: 'calc', paths: ['t/'] },
  ];
  assert.deepEqual(ownersOf('t/a', { ...context, map: {}, oracles: reversed }), ['calc', 'ledger']);
  const map = { ledger: ['src/'], calc: ['src/'] };
  assert.deepEqual(ownersOf('src/a', { ...context, map }), ['calc', 'ledger']);
});

test('ownersOf lets the longest covering map path decide', () => {
  const map = { calc: ['src/'], ledger: ['src/ledger/'] };
  assert.deepEqual(ownersOf('src/ledger/a.mjs', { ...context, map }), ['ledger']);
});

test('validEntries gives null for a root or "products" that is no object', () => {
  assert.equal(validEntries('null', context), null);
  assert.equal(validEntries('{}', context), null);
  assert.equal(validEntries('{"products":null}', context), null);
});

test('draftMap reads setup and fix Cards too', () => {
  for (const kind of ['setup', 'fix']) {
    assert.deepEqual(draft([card('calc', { kind, files: ['a.mjs'] })], ['a.mjs']), { calc: ['a.mjs'] }, kind);
  }
});

test('draftMap gives no owner to an editor for a file that its Card deletes', () => {
  const cards = [card('calc', { files: ['a.mjs', 'b.mjs'], deleted: ['a.mjs'] })];
  assert.deepEqual(draft(cards, ['a.mjs', 'b.mjs']), { calc: ['b.mjs'] });
});

test('draftMap folds a folder whose files share owners, whatever the order of their Cards', () => {
  const cards = [
    card('ledger', { files: ['a/one.mjs'] }),
    card('calc', { files: ['a/one.mjs', 'a/two.mjs'] }),
    card('ledger', { files: ['a/two.mjs'] }),
  ];
  assert.deepEqual(draft(cards, ['a/one.mjs', 'a/two.mjs']), { calc: ['a/'], ledger: ['a/'] });
});

test('draftMap folds a nested folder below a folder of mixed owners', () => {
  const cards = [
    card('calc', { files: ['x/sub/one.mjs', 'x/sub/two.mjs'] }),
    card('ledger', { files: ['x/three.mjs'] }),
  ];
  assert.deepEqual(draft(cards, ['x/sub/one.mjs', 'x/sub/two.mjs', 'x/three.mjs']), {
    calc: ['x/sub/'],
    ledger: ['x/three.mjs'],
  });
});

test('draftMap never folds the root for files in separate folders', () => {
  const tracked = ['p/one.mjs', 'q/two.mjs'];
  assert.deepEqual(draft([card('calc', { files: tracked })], tracked), { calc: tracked });
});

test('draftMap leaves out a tracked file that a map cannot list', () => {
  const tracked = ['odd\\name.mjs'];
  assert.deepEqual(draft([card('calc', { files: tracked })], tracked), {});
});
