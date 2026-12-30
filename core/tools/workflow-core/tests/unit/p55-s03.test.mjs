import assert from 'node:assert/strict';
import { test } from 'node:test';

const retireSlow = await import('../../../../skills/retire-product/scripts/retire-slow-core.mjs').catch(() => ({}));

const isOutgoing = (path) => path.startsWith('tests/ledger/');
const byPath = (entries) => [...entries].sort((a, b) => (a.path < b.path ? -1 : 1));

const OTHERS = [
  { path: 'tests/calc/a.test.mjs', state: 'waiting', seconds: 4.5 },
  { path: 'tests/calc/c.test.mjs', state: 'stays', seconds: 3.2, reason: 'connection between two commands' },
  { path: 'tests/tax/d.test.mjs', state: 'moved', seconds: 7.1, to: ['tests/tax/unit/d.test.mjs'] },
];

const MOVED = {
  path: 'tests/ledger/c.test.mjs',
  state: 'moved',
  seconds: 6.4,
  to: ['tests/ledger/unit/c.test.mjs'],
};

const NEW_PATHS = {
  'tests/ledger/c.test.mjs': 'tests/calc/ledger-c.test.mjs',
  'tests/ledger/unit/c.test.mjs': 'tests/calc/unit/ledger-c.test.mjs',
};

test('[R142-32] a retirement rewrites both paths of a moved entry, or removes the entry when one is gone', () => {
  const rewritten = {
    ...MOVED,
    path: 'tests/calc/ledger-c.test.mjs',
    to: ['tests/calc/unit/ledger-c.test.mjs'],
  };
  // Each case is `[outgoing paths without a new path, expected entries]`.
  const cases = [
    [[], [...OTHERS, rewritten]],
    [['tests/ledger/c.test.mjs'], OTHERS],
    [['tests/ledger/unit/c.test.mjs'], OTHERS],
  ];
  for (const [gone, expected] of cases) {
    const newPathOf = (path) => (gone.includes(path) ? null : (NEW_PATHS[path] ?? null));

    const got = retireSlow.retiredEntries(structuredClone([...OTHERS, MOVED]), { isOutgoing, newPathOf });

    assert.deepEqual(byPath(got), byPath(expected), `gone: ${gone.join(', ') || 'none'}`);
  }
});

test('[R142-33] the Keep row counts each entry that names an outgoing path in path or to', () => {
  const named = [
    { path: 'tests/ledger/a.test.mjs', state: 'waiting', seconds: 5 },
    MOVED,
    { path: 'tests/calc/e.test.mjs', state: 'moved', seconds: 8, to: ['tests/ledger/unit/e.test.mjs'] },
  ];

  const counted = retireSlow.slowRow({ entries: [...OTHERS, ...named], isOutgoing });
  const none = retireSlow.slowRow({ entries: OTHERS, isOutgoing });

  assert.deepEqual(counted, { count: 3 });
  assert.equal(none, null);
});
