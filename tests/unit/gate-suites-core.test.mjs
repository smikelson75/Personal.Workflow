import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deferredDue,
  deferredReport,
  emptyState,
  gateSettings,
  latestCompleted,
  passMode,
  readState,
  readPassFile,
  readTap,
  report,
  reverifyLines,
  segmentCommand,
  splitSuite,
  tracedNames,
  traceIds,
  traceReport,
} from '../../.github/skills/pull-work/scripts/gate-suites-core.mjs';

const others = [
  { slug: 'zeta', oracles: ['tests/shared', 'tests/zeta'] },
  { slug: 'beta', oracles: ['tests/shared/', './tests/beta'] },
];
const split = (suite, options = {}) => splitSuite(suite, { active: ['tests/own'], others, ...options });
const texts = (segment) => segment.tokens.map((token) => token.text);
const options = { known: [], excludeSpan: null, nodeSuite: true };

test('gateSettings reads the suite, the exclude span, and only later-owned header Known Failures', () => {
  const phaseText = [
    '# P04 - work',
    '- **Harness:**',
    '  - run: `node --test`; exclude with `--skip "<ids>"`',
    '- **Known failures:**',
    '  - `later` - owner P06',
    '  - `this one` - owner P04',
    '  - `a\u2028b` - owner P05',
    '- **Gate:**',
    '  - suite: `npm test`',
    '## S01 - card',
    '- **Known failures:**',
    '  - `in a card` - owner P09',
  ].join('\r\n');
  assert.deepEqual(gateSettings(phaseText, 'P04'), {
    suite: 'npm test',
    excludeSpan: '--skip "<ids>"',
    known: ['later', 'a\u2028b'],
  });
  assert.deepEqual(gateSettings('# P04', 'P04'), { suite: null, excludeSpan: null, known: [] });
});

test('splitSuite gives each sibling its paths and keeps the rest in the own part', () => {
  const { own, siblings } = split(
    'npm run lint && node --test "tests/zeta/*.mjs" "tests/own/*.mjs" tests/other/a.mjs tests/beta && node --test tests/beta/b.mjs',
  );
  assert.deepEqual(own.map(texts), [
    ['npm', 'run', 'lint'],
    ['node', '--test', 'tests/own/*.mjs', 'tests/other/a.mjs'],
  ]);
  assert.deepEqual(
    siblings.map((part) => [part.slug, part.segments.map(texts)]),
    [
      ['beta', [['node', '--test', 'tests/beta'], ['node', '--test', 'tests/beta/b.mjs']]],
      ['zeta', [['node', '--test', 'tests/zeta/*.mjs']]],
    ],
  );
});

test('a path under entries of two siblings goes to the first slug, and the active Product wins over both', () => {
  assert.deepEqual(split('node --test tests/shared/a.mjs').siblings.map((part) => part.slug), ['beta']);
  assert.deepEqual(split('node --test tests/shared/a.mjs', { active: ['tests/shared'] }).siblings, []);
});

test('a glob above an Oracle entry is split by file when it holds a sibling file', () => {
  const expand = () => ['tests/beta/b.mjs', 'tests/own/a.mjs'];
  const { own, siblings } = split('node --test "tests/**/*.mjs"', { expand });
  assert.deepEqual(own.map(texts), [['node', '--test', 'tests/own/a.mjs']]);
  assert.deepEqual(siblings[0].segments.map(texts), [['node', '--test', 'tests/beta/b.mjs']]);
});

test('a glob above an Oracle entry stays as written without a sibling file or without expand', () => {
  for (const extra of [{ expand: () => ['tests/own/a.mjs'] }, {}]) {
    const { own, siblings } = split('node --test "tests/**/*.mjs"', extra);
    assert.deepEqual(own.map((segment) => segment.text), ['node --test "tests/**/*.mjs"']);
    assert.deepEqual(siblings, []);
  }
});

test('segmentCommand starts a Node runner from its tokens with TAP and the skip pattern', () => {
  const [segment] = split('node --test --test-reporter=spec "tests/own/*.mjs"').own;
  assert.deepEqual(segmentCommand(segment, { ...options, known: ['a (b)', 'c'] }), {
    argv: ['node', '--test', '--test-skip-pattern=^a \\(b\\)$|^c$', '--test-reporter=tap', 'tests/own/*.mjs'],
  });
});

test('segmentCommand appends the exclude span to another runner, and stops when it cannot', () => {
  const [segment] = split('npx mocha "tests/own/*.js"').own;
  const known = ['a.&'];
  assert.deepEqual(segmentCommand(segment, options), { shell: 'npx mocha "tests/own/*.js"' });
  assert.deepEqual(segmentCommand(segment, { ...options, known, excludeSpan: '--skip "<regex>"' }), {
    shell: 'npx mocha "tests/own/*.js" --skip "^a\\.&$"',
  });
  const stop = { stop: 'cannot exclude a Known Failure' };
  assert.deepEqual(segmentCommand(segment, { ...options, known }), stop);
  assert.deepEqual(segmentCommand(segment, { ...options, known: ['"a"'], excludeSpan: '--skip <ids>' }), stop);
});

test('segmentCommand escapes a TAP-escaped title for the Node skip pattern', () => {
  const [segment] = split('node --test tests/own/a.mjs').own;
  assert.deepEqual(segmentCommand(segment, { ...options, known: ['legacy \\# parse'] }).argv, [
    'node',
    '--test',
    '--test-skip-pattern=^legacy # parse$',
    '--test-reporter=tap',
    'tests/own/a.mjs',
  ]);
  assert.deepEqual(segmentCommand(segment, { ...options, known: ['a\\\\b'] }).argv, [
    'node',
    '--test',
    '--test-skip-pattern=^a\\\\b$',
    '--test-reporter=tap',
    'tests/own/a.mjs',
  ]);
});

test('segmentCommand stops a non-Node segment for each shell-unsafe character of an unescaped title', () => {
  const [segment] = split('npx mocha tests/own/a.js').own;
  const stop = { stop: 'cannot exclude a Known Failure' };
  for (const title of ['a"b', 'a$b', 'a`b', 'a\\\\b', 'a%b']) {
    assert.deepEqual(segmentCommand(segment, { ...options, known: [title], excludeSpan: '--skip "<regex>"' }), stop);
  }
});

test('segmentCommand leaves a step that runs no test beside a Node runner as written', () => {
  const [lint] = split('npm run lint && node --test').own;
  assert.deepEqual(segmentCommand(lint, { ...options, known: ['a'] }), { shell: 'npm run lint' });
});

test('readTap reads results, directives, and escapes, and tells whether the text is complete', () => {
  const tap = [
    'TAP version 13',
    '    not ok 1 - nested \\# one',
    'ok 1 - back\\\\slash',
    'not ok 2 - later # TODO',
    'ok - skipped # SKIP reason',
    'ok 4',
    '1..4',
  ].join('\n');
  const { results, complete } = readTap(tap);
  assert.equal(complete, true);
  assert.deepEqual(
    results.map((result) => [result.title, result.passed, result.failed, result.top]),
    [
      ['nested # one', false, true, false],
      ['back\\slash', true, false, true],
      ['later', false, false, true],
      ['skipped', false, false, true],
      ['', true, false, true],
    ],
  );
});

test('readTap calls a text without a plan line, or with a short count, incomplete', () => {
  assert.equal(readTap('ok 1 - a').complete, false);
  assert.equal(readTap('ok 1 - a\n1..2').complete, false);
  assert.equal(readTap('1..0').complete, true);
});

test('readState counts a file that does not parse or has another version as no state', () => {
  assert.deepEqual(readState('{'), emptyState());
  assert.deepEqual(readState('null'), emptyState());
  assert.deepEqual(readState('{"version":2,"full":{}}'), emptyState());
  const state = { ...emptyState(), full: { head: 'a', base: null } };
  assert.deepEqual(readState(JSON.stringify(state)), state);
});

test('passMode is reduced only after a full pass on the same base and an ancestor head', () => {
  const full = { ...emptyState(), full: { head: 'a', base: 'm1' } };
  const ok = { siblings: ['ledger'], forced: false, base: 'm1', headKnown: true };
  assert.equal(passMode(full, ok), 'reduced');
  assert.equal(passMode(full, { ...ok, siblings: [] }), 'full');
  assert.equal(passMode(full, { ...ok, forced: true }), 'full');
  assert.equal(passMode(full, { ...ok, headKnown: false }), 'full');
  assert.equal(passMode(full, { ...ok, base: null }), 'full');
  assert.equal(passMode(full, { ...ok, base: 'm2' }), 'full');
  assert.equal(passMode(emptyState(), ok), 'full');
  assert.equal(passMode(null, ok), 'full');
});

test('report prints at most 20 failing titles and counts the rest', () => {
  const results = Array.from({ length: 22 }, (_, i) => ({ title: `t${i}`, failed: true, top: true }));
  const lines = report({ results, failed: true, folder: 'f' });
  assert.equal(lines[1], 'Suite: fail - 22 failing');
  assert.equal(lines.length, 2 + 20 + 1 + 1);
  assert.equal(lines.at(-2), '- 2 more');
});

test('report names the deferred Products and counts column-0 results on a pass', () => {
  const results = [{ top: true }, { top: false }];
  assert.deepEqual(report({ deferred: ['a', 'b'], results, failed: false, folder: 'f' }), [
    'Gate suites: deferred a, b',
    'Suite: pass - 1 tests',
    'Suite results: f',
  ]);
});

test('deferredDue needs a sibling part and a last pass that was not full', () => {
  assert.equal(deferredDue(emptyState(), true), true);
  assert.equal(deferredDue({ ...emptyState(), last: { mode: 'reduced', head: 'a' } }, true), true);
  assert.equal(deferredDue({ ...emptyState(), last: { mode: 'full', head: 'a' } }, true), false);
  assert.equal(deferredDue(emptyState(), false), false);
});

test('deferredReport names every Product on a pass, and the failing ones, titles, and fix commits on a failure', () => {
  const run = { slugs: ['a', 'b'], results: [{ title: 't', failed: true }, { title: 'u', failed: false }], folder: 'f' };
  assert.deepEqual(deferredReport({ ...run, failed: [], results: [], fixCommits: [] }), [
    'Deferred suites: pass - a, b',
    'Suite results: f',
  ]);
  assert.deepEqual(deferredReport({ ...run, failed: ['b'], fixCommits: ['Fix commit: 1 x'] }), [
    'Deferred suites: fail - b',
    '- t',
    'Fix commit: 1 x',
    'Suite results: f',
  ]);
});

test('traceIds reads each ID once from the first traceability line after the Gate', () => {
  const text = [
    '# P04 - work',
    '  - traceability: R9-09',
    '- **Gate:**',
    '  - suite: `npm test`',
    '  - traceability: `node trace.mjs calc P04` R3-01 R3-01 Q-one-two',
    '  - traceability: R4-04',
    '  - mutation: none',
  ].join('\n');
  assert.deepEqual(traceIds(text), ['R3-01', 'Q-one-two']);
  assert.deepEqual(traceIds('- **Gate:**\n  - traceability: no id here'), []);
  assert.deepEqual(traceIds('# P04\n  - traceability: R3-01'), []);
});

test('readPassFile skips own command output and marks a truncated file incomplete', () => {
  assert.deepEqual(readPassFile('own-1.tap', 'Lint ok\n'), { skip: true });
  assert.equal(readPassFile('ledger-1.tap', 'Lint ok\n').skip, undefined);
  assert.equal(readPassFile('ledger-1.tap', 'Lint ok\n').complete, false);
  assert.equal(readPassFile('own-1.tap', 'TAP version 13\nok 1 - a\n').complete, false);
  assert.equal(readPassFile('own-1.tap', 'TAP version 13\n1..1\nok 1 - a\n').complete, true);
  assert.equal(readPassFile('own-1.tap', 'TAP version 13\n1..1\nok 1 - a\n').own, true);
});

test('traceReport covers an ID only from a passing own result and lists unlisted failures', () => {
  const pass = (title) => ({ title, passed: true, failed: false, top: true });
  const fail = (title) => ({ title, passed: false, failed: true, top: true });
  const ids = ['R3-01', 'R3-02'];
  const sibling = { own: false, complete: true, results: [pass('[R3-02] ledger')] };
  assert.deepEqual(
    traceReport({ ids, files: [{ own: true, results: [pass('[R3-01] a'), fail('[R3-02] b')] }], known: [] }),
    { code: 1, lines: ['unlisted failing test: [R3-02] b', 'no passing test for: R3-02'] },
  );
  assert.deepEqual(traceReport({ ids, files: [{ own: true, results: [pass('[R3-01] a')] }, sibling], known: [] }), {
    code: 1,
    lines: ['no passing test for: R3-02'],
  });
  assert.deepEqual(traceReport({ ids, files: [{ own: true, results: [pass('[R3-01] a'), pass('[R3-02] b')] }], known: [] }), {
    code: 0,
    lines: ['Traceability: pass - 2 IDs'],
  });
});

test('traceReport leaves out a failing test that a later-owned Known Failure lists, with or without escapes', () => {
  const files = [{ own: true, results: [{ title: '[R3-01] a', passed: true, failed: false, top: true }, { title: 'old a # x', passed: false, failed: true, top: true }] }];
  assert.deepEqual(traceReport({ ids: ['R3-01'], files, known: ['old a \\# x'] }), {
    code: 0,
    lines: ['Traceability: pass - 1 IDs'],
  });
  assert.deepEqual(traceReport({ ids: ['R3-01'], files, known: ['old a # x'] }).code, 0);
  assert.deepEqual(traceReport({ ids: ['R3-01'], files, known: [] }).lines[0], 'unlisted failing test: old a # x');
});

test('latestCompleted picks the highest-numbered completed row, or none', () => {
  const rows = new Map([
    ['P02', 'completed'],
    ['P10', 'completed'],
    ['P09', 'in progress'],
  ]);
  assert.equal(latestCompleted(rows), 'P10');
  assert.equal(latestCompleted(new Map([['P01', 'gating']])), null);
  assert.equal(latestCompleted(new Map()), null);
});

test('reverifyLines names the Phases and the merges not under a listed full pass, and none otherwise', () => {
  const isAncestor = (sha, head) => sha === 'm1' && head === 'h1';
  const phases = [{ slug: 'calc', phase: 'P04', full: { head: 'h1', base: 'b1', passed: true } }];
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b2', merges: ['m1', 'm2'], isAncestor }), [
    'Re-verify: calc P04',
    'Merge: m2',
  ]);
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b1', merges: ['m1', 'm2'], isAncestor }), ['Re-verify: none']);
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b2', merges: [], isAncestor }), ['Re-verify: none']);
  assert.deepEqual(reverifyLines({ phases: [], mergeBase: 'b2', merges: ['m1'], isAncestor }), ['Re-verify: none']);
  assert.deepEqual(
    reverifyLines({ phases: [{ slug: 'calc', phase: 'P04', full: null }], mergeBase: 'b2', merges: ['m1'], isAncestor }),
    ['Re-verify: calc P04', 'Merge: m1'],
  );
});

test('gateSettings reads the suite and exclude lines only at their own indent, with any spacing after the label', () => {
  const nested = ['    - suite: `no`', '    - run: exclude `no`'];
  const read = (lines) => gateSettings([...nested, ...lines].join('\n'), 'P04');
  assert.equal(read(['  - suite:`a`']).suite, 'a');
  assert.equal(read(['  - suite:   `b`']).suite, 'b');
  assert.equal(read(['  - run: `t`; exclude `--skip <ids>`']).excludeSpan, '--skip <ids>');
});

test('gateSettings takes a Known Failure only from a whole entry line of the Known failures list', () => {
  const header = [
    '# P04',
    '  - `before any list` - owner P09',
    '- **Known failures:**',
    '  a note that is no entry',
    '  - `trailing space` - owner P09  ',
    '  - `trailing words` - owner P09 (see note)',
    '  note  - `leading words` - owner P09',
    '- **Gate:**',
    '  - `under the Gate` - owner P09',
    '## S01 - card',
  ];
  assert.deepEqual(gateSettings(header.join('\n'), 'P04').known, ['trailing space']);
  const noCard = '# P04\n- **Known failures:**\n  - `on the last line` - owner P09';
  assert.deepEqual(gateSettings(noCard, 'P04').known, ['on the last line']);
});

test('splitSuite matches a parent folder path and an Oracle entry with trailing slashes as written', () => {
  const run = (suite, oracles) => splitSuite(suite, { active: [], others: [{ slug: 'beta', oracles }] });
  assert.deepEqual(run('node --test ../config/a.mjs', ['.config']).siblings, []);
  assert.equal(run('node --test tests/beta/b.mjs', ['tests/beta//']).siblings[0].slug, 'beta');
});

test('splitSuite orders siblings by slug from any input order, and the first slug owns a shared path', () => {
  const slugs = ['alpha', 'beta', 'gamma'];
  for (const order of [slugs, ['gamma', 'alpha', 'beta'], ['beta', 'gamma', 'alpha']]) {
    const many = order.map((slug) => ({ slug, oracles: ['tests/shared', `tests/${slug}`] }));
    const suite = 'node --test tests/gamma tests/beta tests/alpha tests/shared';
    const { siblings } = splitSuite(suite, { active: [], others: many });
    assert.deepEqual(siblings.map((part) => part.slug), slugs);
    assert.ok(texts(siblings[0].segments[0]).includes('tests/shared'));
  }
});

test('a glob from the repository root is split by file', () => {
  const expand = () => ['tests/beta/b.mjs'];
  for (const glob of ['**/*.mjs', './././**/*.mjs']) {
    const { siblings } = split(`node --test "${glob}"`, { expand });
    assert.deepEqual(siblings.map((part) => part.segments.map(texts)), [[['node', '--test', 'tests/beta/b.mjs']]]);
  }
});

test('a glob that lies above no Oracle entry stays as written even when its files would have an owner', () => {
  const { own, siblings } = split('node --test "lib/*.mjs"', { expand: () => ['tests/beta/b.mjs'] });
  assert.deepEqual(own.map((segment) => segment.text), ['node --test "lib/*.mjs"']);
  assert.deepEqual(siblings, []);
});

test('a glob in the folder of a repository-root Oracle entry is not above it and stays as written', () => {
  const suite = 'node --test "/*.mjs"';
  const { siblings } = splitSuite(suite, {
    active: [],
    others: [{ slug: 'beta', oracles: ['./'] }],
    expand: () => ['/a.mjs'],
  });
  assert.deepEqual(siblings.map((part) => part.segments.map((segment) => segment.text)), [[suite]]);
});

test('a glob above only a sibling Oracle entry is split by file', () => {
  const { siblings } = split('node --test "tests/**/*.mjs"', {
    active: ['spec/own'],
    expand: () => ['tests/beta/b.mjs'],
  });
  assert.deepEqual(siblings.map((part) => part.slug), ['beta']);
});

test('a flag that holds a glob is kept as written and never split into files', () => {
  const { own, siblings } = split('npx mocha tests/own/a.js --ignore=**/x', { expand: () => ['tests/beta/b.js'] });
  assert.deepEqual(own.map((segment) => segment.text), ['npx mocha tests/own/a.js --ignore=**/x']);
  assert.deepEqual(siblings, []);
});

test('a segment keeps its text only when all of it runs in one part', () => {
  const whole = split('node  --test tests/beta/b.mjs');
  assert.equal(whole.siblings[0].segments[0].text, 'node  --test tests/beta/b.mjs');

  const mixed = split('node --test tests/own/a.mjs tests/beta/b.mjs tests/zeta/c.mjs');
  assert.equal(mixed.own[0].text, null);
  assert.deepEqual(segmentCommand(mixed.own[0], options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/own/a.mjs'],
  });
  assert.deepEqual(mixed.siblings.map((part) => part.segments[0].text), [null, null]);
});

test('a sibling glob expanded to files starts those files, quoted where needed', () => {
  const expand = () => ['tests/beta/b c.mjs', 'tests/beta/d e.mjs'];
  const [node] = split('node --test "tests/**/*.mjs"', { expand }).siblings[0].segments;
  assert.equal(node.text, null);
  assert.deepEqual(segmentCommand(node, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/beta/b c.mjs', 'tests/beta/d e.mjs'],
  });
  const [other] = split('npx mocha "tests/**/*.mjs"', { expand }).siblings[0].segments;
  assert.equal(other.text, null);
  assert.deepEqual(segmentCommand(other, options), {
    shell: 'npx mocha "tests/beta/b c.mjs" "tests/beta/d e.mjs"',
  });
});

test('segmentCommand excludes Known Failures from a segment with test paths, or the last one without a Node runner', () => {
  const settings = { known: ['a'], excludeSpan: '--skip <ids>', nodeSuite: false };
  const [first, last] = split('npm run lint && npm test').own;
  assert.deepEqual(segmentCommand(first, settings), { shell: 'npm run lint' });
  assert.deepEqual(segmentCommand(last, settings), { shell: 'npm test --skip ^a$' });
  assert.deepEqual(segmentCommand(last, { ...settings, nodeSuite: true }), { shell: 'npm test' });
  const [sibling] = split('npx mocha tests/beta/b.js').siblings[0].segments;
  assert.deepEqual(segmentCommand(sibling, { ...settings, nodeSuite: true }), {
    shell: 'npx mocha tests/beta/b.js --skip ^a$',
  });
});

test('segmentCommand stops when any one Known Failure holds a double quote', () => {
  const [segment] = split('npx mocha tests/own/a.js').own;
  assert.deepEqual(segmentCommand(segment, { ...options, known: ['a', '"b"'], excludeSpan: '--skip <ids>' }), {
    stop: 'cannot exclude a Known Failure',
  });
});

test('segmentCommand adds no skip pattern to a Node runner without Known Failures', () => {
  const [segment] = split('node --test tests/own/a.mjs').own;
  assert.deepEqual(segmentCommand(segment, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/own/a.mjs'],
  });
});

test('readTap drops the number and dash of a result however they are spaced', () => {
  const { results } = readTap('ok  7 - a\nok 12 - b\nok 13  - c\nok 1 - d\re\r');
  assert.deepEqual(results.map((result) => result.title), ['a', 'b', 'c', 'd\re']);
});

test('readTap adds up the plan lines and reads a plan only at the start of a line', () => {
  assert.equal(readTap('ok 1 - a\n1..1\nok 1 - b\n1..1').complete, true);
  assert.equal(readTap('# range 1..5\nok 1 - a\n1..1').complete, true);
  const ten = Array.from({ length: 10 }, (_, i) => `ok ${i + 1} - t`);
  assert.equal(readTap([...ten, '1..10'].join('\n')).complete, true);
});

test('passMode is full when neither the saved pass nor the run has a merge base', () => {
  const state = { ...emptyState(), full: { head: 'a', base: null } };
  assert.equal(passMode(state, { siblings: ['ledger'], forced: false, base: null, headKnown: true }), 'full');
});

test('traceIds reads a two-digit rule number and only a line that starts with the Gate label', () => {
  assert.deepEqual(traceIds('- **Gate:** per Phase\n  - traceability: R12-01'), ['R12-01']);
  assert.deepEqual(traceIds('see - **Gate:**\n  - traceability: R3-01'), []);
});

test('readPassFile skips an own file only when no line of it is TAP', () => {
  const skipped = (name, text) => readPassFile(name, text).skip === true;
  assert.equal(skipped('own-10.tap', 'Lint ok'), true);
  assert.equal(skipped('not-own-1.tap', 'Lint ok'), false);
  assert.equal(skipped('own-1.tap.tap', 'Lint ok'), false);
  assert.equal(skipped('own-1.tap', 'the runner writes TAP version 13'), true);
  assert.equal(skipped('own-1.tap', 'TAP version 13\ncrashed'), false);
  assert.equal(skipped('own-1.tap', 'crashed\n1..0'), false);
  assert.equal(skipped('own-1.tap', 'ok 1 - a'), false);
});

test('traceReport treats a failure as listed only when a Known Failure names that title', () => {
  const files = (title) => [{ own: true, results: [{ title, passed: false, failed: true, top: true }] }];
  assert.deepEqual(traceReport({ ids: [], files: files('a'), known: ['other'] }).lines, ['unlisted failing test: a']);
  const raw = 'x \\\\ y';
  assert.equal(traceReport({ ids: [], files: files(raw), known: [raw] }).code, 0);
});

test('traceReport separates the IDs that have no passing test', () => {
  assert.deepEqual(traceReport({ ids: ['R3-01', 'R3-02'], files: [], known: [] }).lines, [
    'no passing test for: R3-01, R3-02',
  ]);
});

test('report of a full pass says so, and 20 failing titles need no count line', () => {
  const results = Array.from({ length: 20 }, (_, i) => ({ title: `t${i}`, failed: true, top: true }));
  const lines = report({ results, failed: true, folder: 'f' });
  assert.equal(lines[0], 'Gate suites: full');
  assert.deepEqual(lines.slice(-2), ['- t19', 'Suite results: f']);
});

test('reverifyLines names the Phases without a passing full pass when another one is covered', () => {
  const phases = [
    { slug: 'calc', phase: 'P04', full: null },
    { slug: 'ledger', phase: 'P02', full: { head: 'h1', base: 'b2', passed: true } },
  ];
  const isAncestor = () => false;
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b2', merges: ['m1'], isAncestor }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('reverifyLines does not count a failing or unmarked full pass as covering', () => {
  const isAncestor = () => true;
  for (const full of [
    { head: 'h1', base: 'b2', passed: false },
    { head: 'h1', base: 'b2' },
  ]) {
    assert.deepEqual(
      reverifyLines({ phases: [{ slug: 'calc', phase: 'P04', full }], mergeBase: 'b2', merges: ['m1'], isAncestor }),
      ['Re-verify: calc P04', 'Merge: m1'],
    );
  }
});

test('reverifyLines counts no full pass as covering when there is no merge base', () => {
  const phases = [{ slug: 'calc', phase: 'P04', full: { head: 'h1', base: null, passed: true } }];
  assert.deepEqual(reverifyLines({ phases, mergeBase: null, merges: ['m1'], isAncestor: () => false }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('reverifyLines treats a missing full pass as uncovered even when the merge base is undefined', () => {
  const phases = [{ slug: 'calc', phase: 'P04', full: null }];
  assert.deepEqual(reverifyLines({ phases, mergeBase: undefined, merges: ['m1'], isAncestor: () => false }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('reverifyLines ignores a passing full pass without a head when it asks which merges are covered', () => {
  const phases = [{ slug: 'calc', phase: 'P04', full: { base: 'b1', passed: true } }];
  const isAncestor = (sha, head) => head === undefined;
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b2', merges: ['m1'], isAncestor }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('reverifyLines lists every merge when no listed Phase saved a full pass', () => {
  const phases = [{ slug: 'calc', phase: 'P04', full: null }];
  assert.deepEqual(reverifyLines({ phases, mergeBase: 'b2', merges: ['m1'], isAncestor: () => true }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('tracedNames keeps only the own files after a reduced pass, and every name otherwise', () => {
  const names = ['ledger-1.tap', 'own-1.tap', 'own-2.tap'];
  assert.deepEqual(tracedNames(names, 'reduced'), ['own-1.tap', 'own-2.tap']);
  const odd = ['own-10.tap', 'own-1.tap.tap', 'not-own-1.tap', 'own-.tap'];
  assert.deepEqual(tracedNames(odd, 'reduced'), ['own-10.tap']);
  assert.deepEqual(tracedNames(names, 'full'), names);
  assert.deepEqual(tracedNames(names, undefined), names);
});

test('deferredReport separates the failing Products', () => {
  const lines = deferredReport({ slugs: ['a', 'b'], failed: ['a', 'b'], results: [], fixCommits: [], folder: 'f' });
  assert.equal(lines[0], 'Deferred suites: fail - a, b');
});
