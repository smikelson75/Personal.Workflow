import assert from 'node:assert/strict';
import { test } from 'node:test';

const slow = await import('../../../../skills/work-planner/scripts/slow-tests-core.mjs').catch(() => ({}));

const ORACLES = [
  { slug: 'calc', paths: ['tests/calc'] },
  { slug: 'ledger', paths: ['tests/ledger'] },
];
const OPTIONS = { oracles: ORACLES, ignoreCase: false };
const A = 'tests/calc/a.test.mjs';
const B = 'tests/calc/b.test.mjs';

const listText = (tests) => JSON.stringify({ tests });
const entry = (path, more = {}) => ({ path, state: 'waiting', seconds: 5, ...more });

// Each case is `[list text, detail]`.
function assertDetails(cases) {
  for (const [text, detail] of cases) {
    const got = slow.parseList(text, OPTIONS);
    assert.deepEqual(got, { detail }, text);
  }
}

// One entry with one fault, and the fault that follows its quoted path.
const faulty = (more, fault, path = A) => [listText([entry(path, more)]), `${JSON.stringify(path)} ${fault}`];

test('[R217-06] parseList names the fault of a file that is not a list', () => {
  const noArray = '"tests" is missing or not an array';
  assertDetails([
    ['{ "tests": [', 'not valid JSON'],
    ['[]', 'not a JSON object'],
    ['{ "tests": [], "extra": 1 }', 'unknown key "extra"'],
    ['{}', noArray],
    ['{ "tests": {} }', noArray],
  ]);
});

test('[R217-06] parseList names each path fault of an entry', () => {
  const noPath = { state: 'waiting', seconds: 5 };
  const notRelative = (path) => faulty({}, 'is not a repo-relative path', path);
  const noAcceptance = (path) => faulty({}, 'is no acceptance test file inside an Oracle', path);
  assertDetails([
    [listText([noPath]), 'entry 1 has no path'],
    [listText([entry(A), noPath]), 'entry 2 has no path'],
    notRelative('tests\\calc\\a.test.mjs'),
    notRelative('/tests/calc/a.test.mjs'),
    notRelative('tests/calc/*.test.mjs'),
    notRelative('tests//calc/a.test.mjs'),
    notRelative('tests/./calc/a.test.mjs'),
    notRelative('tests/calc/../calc/a.test.mjs'),
    noAcceptance('src/a.test.mjs'),
    noAcceptance('tests/calc/unit/a.test.mjs'),
    [listText([entry(A), entry(A)]), `"${A}" is listed twice`],
    [listText([entry(B), entry(A)]), `"${A}" is not in path order`],
  ]);
});

test('[R217-06] parseList names each value fault of an entry', () => {
  const noSeconds = (seconds) => faulty({ seconds }, 'has no seconds with one decimal');
  const noReason = (reason) => faulty({ state: 'stays', reason }, 'needs a reason');
  const noTo = (to) => faulty({ state: 'moved', to }, 'needs to');
  assertDetails([
    faulty({ note: 'x' }, 'has an unknown key "note"'),
    faulty({ state: 'later' }, 'has the state "later"'),
    noSeconds(undefined),
    noSeconds('5'),
    noSeconds(-1),
    noSeconds(4.55),
    noReason(undefined),
    noReason('   '),
    noReason(5),
    faulty({ reason: 'connection between two commands' }, 'has a reason without the state stays'),
    noTo(undefined),
    noTo([]),
    noTo('tests/calc/unit/a.test.mjs'),
    faulty({ to: ['tests/calc/unit/a.test.mjs'] }, 'has to without the state moved'),
    faulty({ state: 'moved', to: [B] }, `names "${B}", which is no locked unit suite`),
  ]);
});

test('[R217-07] selectEntries sorts by time and then by path, cuts at top, and filters by Product', () => {
  const a = entry(A);
  const b = entry(B);
  const c = entry('tests/calc/c.test.mjs', { seconds: 9 });
  const top = slow.selectEntries([b, c, a], { ...OPTIONS, top: 2 });
  assert.deepEqual(top, [c, a]);
  const ledger = slow.selectEntries([b, c, a], { ...OPTIONS, product: 'ledger' });
  assert.deepEqual(ledger, []);
});

test('[R217-08] namesSource is true for a text that names the source', () => {
  const texts = [
    "const SCRIPT = 'core/x/scripts/total.mjs';",
    "await import('../../../core/x/scripts/total.mjs');",
    "const SCRIPT = join(ROOT, 'core', 'x', 'scripts', 'total.mjs');",
    "const NAME = 'total.mjs';",
  ];
  const got = texts.map((text) => slow.namesSource(text, 'core/x/scripts/total.mjs'));
  assert.deepEqual(got, [true, true, true, true]);
});

test('[R217-08] namesSource is false for a text that names only another file', () => {
  const texts = [
    "const SCRIPT = 'core/y/scripts/total.mjs';",
    "const NAME = 'subtotal.mjs';",
    "const COPY = 'total.mjs.bak';",
  ];
  const got = texts.map((text) => slow.namesSource(text, 'core/x/scripts/total.mjs'));
  assert.deepEqual(got, [false, false, false]);
});

test('[R217-09] parseList reads what formatList returns as the same entries sorted by path', () => {
  const upper = entry('tests/calc/B.test.mjs', { seconds: 4.5 });
  const stays = { path: A, state: 'stays', seconds: 3.2, reason: 'connection between two commands' };
  const moved = { path: B, state: 'moved', seconds: 7.1, to: ['tests/calc/unit/b.test.mjs'] };
  const ledger = entry('tests/ledger/a.test.mjs');
  const shuffled = [
    ledger,
    { to: moved.to, seconds: moved.seconds, state: moved.state, path: moved.path },
    upper,
    { reason: stays.reason, seconds: stays.seconds, state: stays.state, path: stays.path },
  ];
  const sorted = [upper, stays, moved, ledger];
  const text = slow.formatList(shuffled);
  assert.equal(text, `${JSON.stringify({ tests: sorted }, null, 2)}\n`);
  const got = slow.parseList(text, OPTIONS);
  assert.deepEqual(got, { entries: sorted });
});

test('[R217-09] parseList compares an Oracle without letter case only with ignoreCase', () => {
  const oracles = [{ slug: 'calc', paths: ['Tests/Calc'] }];
  const text = listText([entry(A)]);
  const folded = slow.parseList(text, { oracles, ignoreCase: true });
  assert.deepEqual(folded, { entries: [entry(A)] });
  const exact = slow.parseList(text, { oracles, ignoreCase: false });
  assert.deepEqual(exact, { detail: `"${A}" is no acceptance test file inside an Oracle` });
});

test('[R217-09] parseList takes no support file of an Oracle as an entry', () => {
  const text = listText([entry('tests/calc/support/helper.mjs')]);
  const got = slow.parseList(text, OPTIONS);
  const detail = '"tests/calc/support/helper.mjs" is no acceptance test file inside an Oracle';
  assert.deepEqual(got, { detail });
});
