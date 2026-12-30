import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aloneRuns,
  breakLines,
  cmdQuotes,
  countsInside,
  covers,
  deferralNote,
  gateSettings,
  judge,
  latestCompleted,
  mergeResults,
  partChain,
  partCommand,
  directBatches,
  readRuns,
  readPassFile,
  readTap,
  report,
  resultCounts,
  rerunResult,
  reverifyLines,
  splitSuite,
  stepCommands,
  traceIds,
  traceReport,
} from '../../core/skills/pull-work/scripts/gate-suites-core.mjs';
import { readSuite } from '../../core/skills/pull-work/scripts/suite-line-core.mjs';

const others = [
  { slug: 'zeta', oracles: ['tests/shared', 'tests/zeta'] },
  { slug: 'beta', oracles: ['tests/shared/', './tests/beta'] },
];
const read = (suite) => readSuite(suite, { exists: () => false });
const split = (suite, options = {}) => splitSuite(read(suite), { suite, active: ['tests/own'], others, ...options });
const options = { known: [], excludeSpan: null };
const direct = (text) => ({ steps: [text], runnerAt: 0, direct: true });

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

test('splitSuite gives each sibling its paths in a command of its own and keeps the rest in the own part', () => {
  const { whole, own, siblings } = split(
    'npm run lint && node --test "tests/zeta/*.mjs" "tests/own/*.mjs" tests/other/a.mjs tests/beta && npm run after',
  );
  assert.equal(whole, false);
  assert.equal(own.text, 'npm run lint && node --test "tests/own/*.mjs" tests/other/a.mjs && npm run after');
  assert.deepEqual(
    siblings.map(({ slug, part }) => [slug, part.text]),
    [
      ['beta', 'npm run lint && node --test tests/beta && npm run after'],
      ['zeta', 'npm run lint && node --test "tests/zeta/*.mjs" && npm run after'],
    ],
  );
});

test('splitSuite leaves out a part with no path, and gives a whole line as written when it is marked or refused', () => {
  const only = split('node --test tests/beta/b.mjs');
  assert.equal(only.own, null);
  assert.deepEqual(
    only.siblings.map((part) => part.slug),
    ['beta'],
  );
  const marked = split('node --test tests/beta/b.mjs tests/own/a.mjs', { marked: true });
  assert.deepEqual(marked.siblings, []);
  assert.equal(marked.whole, true);
  assert.equal(marked.own.text, 'node --test tests/beta/b.mjs tests/own/a.mjs');
  const refused = split('npm test');
  assert.equal(refused.whole, true);
  assert.deepEqual([refused.own.text, refused.siblings], ['npm test', []]);
  assert.deepEqual(partCommand(refused.own, options), { shell: 'npm test' });
  assert.equal(split('node --test --test-reporter dot tests/beta/b.mjs').own.direct, true);
  assert.equal(split('node --test tests/own/a.mjs | cat').own.direct, false);
  assert.equal(split('cd tools && node --test a.test.mjs').own.direct, false);
});

test('deferralNote names the reason only for an unmarked refused line with an Oracle entry of another Plan', () => {
  const refused = read('npm test');
  const input = { marked: false, active: ['tests/own'], others };
  assert.equal(deferralNote(refused, input), 'Sibling deferral off: no test path or glob');
  assert.equal(deferralNote(refused, { ...input, marked: true }), null);
  assert.equal(deferralNote(read('node --test tests/own/a.mjs'), input), null);
  assert.equal(deferralNote(refused, { ...input, others: [] }), null);
  assert.equal(deferralNote(refused, { ...input, others: [{ slug: 'beta', oracles: [] }] }), null);
  assert.equal(deferralNote(refused, { ...input, others: [{ slug: 'beta', oracles: ['tests/own/x'] }] }), null);
});

test('report puts the note directly after the Gate suites line', () => {
  const lines = report({
    tests: 0,
    breaks: [],
    alone: [],
    unnamed: false,
    fixCommits: [],
    folder: 'f',
    note: 'Sibling deferral off: x',
  });
  assert.deepEqual(lines.slice(0, 2), ['Gate suites: full', 'Sibling deferral off: x']);
});

test('a path under entries of two siblings goes to the first slug, and the active Product wins over both', () => {
  assert.deepEqual(
    split('node --test tests/shared/a.mjs').siblings.map((part) => part.slug),
    ['beta'],
  );
  assert.deepEqual(split('node --test tests/shared/a.mjs', { active: ['tests/shared'] }).siblings, []);
});

test('a glob above an Oracle entry is split by file when it holds a sibling file', () => {
  const expand = () => ['tests/beta/b.mjs', 'tests/own/a.mjs'];
  const { own, siblings } = split('node --test "tests/**/*.mjs"', { expand });
  assert.equal(own.text, 'node --test tests/own/a.mjs');
  assert.equal(siblings[0].part.text, 'node --test tests/beta/b.mjs');
});

test('a glob above an Oracle entry stays as written without a sibling file or without expand', () => {
  for (const extra of [{ expand: () => ['tests/own/a.mjs'] }, {}]) {
    const { own, siblings } = split('node --test "tests/**/*.mjs"', extra);
    assert.equal(own.text, 'node --test "tests/**/*.mjs"');
    assert.deepEqual(siblings, []);
  }
});

test('partCommand starts a one-step Node runner from its tokens with TAP and the skip pattern', () => {
  const { own } = split('node --test --test-reporter=spec "tests/own/*.mjs"');
  assert.deepEqual(partCommand(own, { ...options, known: ['a (b)', 'c'] }), {
    argv: ['node', '--test', '--test-skip-pattern=^a \\(b\\)$|^c$', '--test-reporter=tap', 'tests/own/*.mjs'],
  });
});

test('partCommand appends the exclude span to another runner, and stops when it cannot', () => {
  const { own } = split('npx mocha "tests/own/*.js"');
  const known = ['a.&'];
  assert.deepEqual(partCommand(own, options), { shell: 'npx mocha "tests/own/*.js"' });
  assert.deepEqual(partCommand(own, { ...options, known, excludeSpan: '--skip "<regex>"' }), {
    shell: 'npx mocha "tests/own/*.js" --skip "^a\\.&$"',
  });
  const stop = { stop: 'cannot exclude a Known Failure' };
  assert.deepEqual(partCommand(own, { ...options, known }), stop);
  assert.deepEqual(partCommand(own, { ...options, known: ['"a"'], excludeSpan: '--skip <ids>' }), stop);
});

test('partCommand escapes a TAP-escaped title for the Node skip pattern', () => {
  const { own } = split('node --test tests/own/a.mjs');
  assert.deepEqual(partCommand(own, { ...options, known: ['legacy \\# parse'] }).argv, [
    'node',
    '--test',
    '--test-skip-pattern=^legacy # parse$',
    '--test-reporter=tap',
    'tests/own/a.mjs',
  ]);
  assert.deepEqual(partCommand(own, { ...options, known: ['a\\\\b'] }).argv, [
    'node',
    '--test',
    '--test-skip-pattern=^a\\\\b$',
    '--test-reporter=tap',
    'tests/own/a.mjs',
  ]);
});

test('partCommand stops a shell part for each shell-unsafe character of an unescaped title', () => {
  const { own } = split('npx mocha tests/own/a.js');
  const stop = { stop: 'cannot exclude a Known Failure' };
  for (const title of ['a"b', 'a$b', 'a`b', 'a\\\\b', 'a%b']) {
    assert.deepEqual(partCommand(own, { ...options, known: [title], excludeSpan: '--skip "<regex>"' }), stop);
  }
});

test('partCommand puts TAP and a quoted skip pattern into each Node step of a shell part, and leaves other steps', () => {
  const { own } = split('npm run build && node --test tests/own/*.test.mjs');
  assert.deepEqual(partCommand(own, options), {
    shell: 'npm run build && node --test --test-reporter=tap tests/own/*.test.mjs',
  });
  assert.deepEqual(partCommand(own, { ...options, known: ['old total'] }), {
    shell: 'npm run build && node --test --test-skip-pattern="^old total$" --test-reporter=tap tests/own/*.test.mjs',
  });
  assert.deepEqual(partCommand(own, { ...options, known: ['a$b'] }), { stop: 'cannot exclude a Known Failure' });
});

test('partCommand puts the exclude span at the end of the runner step, or of the last step of a whole line', () => {
  const settings = { known: ['a'], excludeSpan: '--skip <ids>' };
  const { own } = split('npm run lint && npx mocha tests/own/a.js && npm run after');
  assert.deepEqual(partCommand(own, settings), {
    shell: 'npm run lint && npx mocha tests/own/a.js --skip ^a$ && npm run after',
  });
  const whole = split('npm run lint && npm test');
  assert.deepEqual(partCommand(whole.own, settings), { shell: 'npm run lint && npm test --skip ^a$' });
  assert.deepEqual(partCommand(whole.own, { ...settings, excludeSpan: null }), {
    stop: 'cannot exclude a Known Failure',
  });
  assert.deepEqual(partCommand(whole.own, { ...settings, known: [] }), { shell: 'npm run lint && npm test' });
});

test('partCommand starts a whole one-step Node runner from tokens, and a part with a cd step in a shell', () => {
  assert.deepEqual(partCommand(split('node --test --test-reporter dot tests/own/a.mjs').own, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/own/a.mjs'],
  });
  assert.deepEqual(partCommand(split('cd tools && node --test tests/a.test.mjs').own, options), {
    shell: 'cd tools && node --test --test-reporter=tap tests/a.test.mjs',
  });
  assert.deepEqual(partCommand(direct('npm test'), options), { shell: 'npm test' });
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
  assert.deepEqual(
    traceReport({ ids, files: [{ own: true, results: [pass('[R3-01] a'), pass('[R3-02] b')] }], known: [] }),
    {
      code: 0,
      lines: ['Traceability: pass - 2 IDs'],
    },
  );
});

test('traceReport leaves out a failing test that a later-owned Known Failure lists, with or without escapes', () => {
  const files = [
    {
      own: true,
      results: [
        { title: '[R3-01] a', passed: true, failed: false, top: true },
        { title: 'old a # x', passed: false, failed: true, top: true },
      ],
    },
  ];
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

test('covers takes the same command text, or a run that held every file of a split line', () => {
  const run = { command: 'a', files: ['t/one', 't/two'] };
  assert.equal(covers(run, { command: 'a', files: null }), true);
  assert.equal(covers(run, { command: 'b', files: ['t/two'] }), true);
  assert.equal(covers(run, { command: 'b', files: ['t/two', 't/three'] }), false);
  assert.equal(covers(run, { command: 'b', files: null }), false);
  assert.equal(covers(run, { command: 'b', files: [] }), false);
  assert.equal(covers({ command: 'a', files: null }, { command: 'b', files: ['t/one'] }), false);
});

test('reverifyLines names each uncovered Phase and the merges that no passing run holds, and none otherwise', () => {
  const isAncestor = (sha, head) => sha === 'm1' && head === 'h1';
  const calc = { slug: 'calc', phase: 'P04', covered: false, passed: 'h1' };
  const merges = ['m1', 'm2'];
  assert.deepEqual(reverifyLines({ phases: [calc], merges, isAncestor }), ['Re-verify: calc P04', 'Merge: m2']);
  assert.deepEqual(reverifyLines({ phases: [calc], merges: [], isAncestor }), ['Re-verify: calc P04']);
  assert.deepEqual(reverifyLines({ phases: [{ ...calc, covered: true }], merges, isAncestor }), ['Re-verify: none']);
  assert.deepEqual(reverifyLines({ phases: [], merges, isAncestor }), ['Re-verify: none']);
});

test('reverifyLines asks no run without a head about a merge', () => {
  const phases = [{ slug: 'calc', phase: 'P04', covered: false, passed: null }];
  assert.deepEqual(reverifyLines({ phases, merges: ['m1'], isAncestor: () => true }), [
    'Re-verify: calc P04',
    'Merge: m1',
  ]);
});

test('gateSettings reads the suite and exclude lines only at their own indent, with any spacing after the label', () => {
  const nested = ['    - suite: `no`', '    - run: exclude `no`'];
  const settingsOf = (lines) => gateSettings([...nested, ...lines].join('\n'), 'P04');
  assert.equal(settingsOf(['  - suite:`a`']).suite, 'a');
  assert.equal(settingsOf(['  - suite:   `b`']).suite, 'b');
  assert.equal(settingsOf(['  - run: `t`; exclude `--skip <ids>`']).excludeSpan, '--skip <ids>');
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
  const run = (suite, oracles) => splitSuite(read(suite), { suite, active: [], others: [{ slug: 'beta', oracles }] });
  assert.deepEqual(run('node --test ../config/a.mjs', ['.config']).siblings, []);
  assert.equal(run('node --test tests/beta/b.mjs', ['tests/beta//']).siblings[0].slug, 'beta');
});

test('splitSuite orders siblings by slug from any input order, and the first slug owns a shared path', () => {
  const slugs = ['alpha', 'beta', 'gamma'];
  for (const order of [slugs, ['gamma', 'alpha', 'beta'], ['beta', 'gamma', 'alpha']]) {
    const many = order.map((slug) => ({ slug, oracles: ['tests/shared', `tests/${slug}`] }));
    const suite = 'node --test tests/gamma tests/beta tests/alpha tests/shared';
    const { siblings } = split(suite, { active: [], others: many });
    assert.deepEqual(
      siblings.map((part) => part.slug),
      slugs,
    );
    assert.ok(siblings[0].part.text.includes('tests/shared'));
  }
});

test('a glob from the repository root is split by file', () => {
  const expand = () => ['tests/beta/b.mjs'];
  for (const glob of ['**/*.mjs', './././**/*.mjs']) {
    const { siblings } = split(`node --test "${glob}"`, { expand });
    assert.deepEqual(
      siblings.map(({ part }) => part.text),
      ['node --test tests/beta/b.mjs'],
    );
  }
});

test('a glob that lies above no Oracle entry stays as written even when its files would have an owner', () => {
  const { own, siblings } = split('node --test "lib/*.mjs"', { expand: () => ['tests/beta/b.mjs'] });
  assert.equal(own.text, 'node --test "lib/*.mjs"');
  assert.deepEqual(siblings, []);
});

test('a glob in the folder of a repository-root Oracle entry is not above it and stays as written', () => {
  const suite = 'node --test "/*.mjs"';
  const { siblings } = split(suite, {
    active: [],
    others: [{ slug: 'beta', oracles: ['./'] }],
    expand: () => ['/a.mjs'],
  });
  assert.deepEqual(
    siblings.map(({ part }) => part.text),
    [suite],
  );
});

test('a glob above only a sibling Oracle entry is split by file', () => {
  const { siblings } = split('node --test "tests/**/*.mjs"', {
    active: ['spec/own'],
    expand: () => ['tests/beta/b.mjs'],
  });
  assert.deepEqual(
    siblings.map((part) => part.slug),
    ['beta'],
  );
});

test('a line with a flag after its paths is refused, so it is kept whole and never split into files', () => {
  const suite = 'npx mocha tests/own/a.js --ignore=**/x';
  const { own, siblings } = split(suite, { expand: () => ['tests/beta/b.js'] });
  assert.equal(own.text, suite);
  assert.deepEqual(siblings, []);
});

test('a part keeps the runner text of the line, and several paths of one owner stay together', () => {
  const mixed = split('node  --test tests/own/a.mjs tests/beta/b.mjs tests/zeta/c.mjs');
  assert.deepEqual(partCommand(mixed.own, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/own/a.mjs'],
  });
  assert.deepEqual(
    mixed.siblings.map((part) => part.part.text),
    ['node --test tests/beta/b.mjs', 'node --test tests/zeta/c.mjs'],
  );
});

test('a sibling glob expanded to files starts those files, quoted where needed', () => {
  const expand = () => ['tests/beta/b c.mjs', 'tests/beta/d e.mjs'];
  const [node] = split('node --test "tests/**/*.mjs"', { expand }).siblings;
  assert.deepEqual(partCommand(node.part, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/beta/b c.mjs', 'tests/beta/d e.mjs'],
  });
  const [other] = split('npx mocha "tests/**/*.mjs"', { expand }).siblings;
  assert.equal(other.part.text, 'npx mocha "tests/beta/b c.mjs" "tests/beta/d e.mjs"');
});

test('partCommand stops when any one Known Failure holds a double quote', () => {
  const { own } = split('npx mocha tests/own/a.js');
  assert.deepEqual(partCommand(own, { ...options, known: ['a', '"b"'], excludeSpan: '--skip <ids>' }), {
    stop: 'cannot exclude a Known Failure',
  });
});

test('a one-step Node part reads single and double quoted spans into its argv, with a lone quote left literal', () => {
  const quoted = split(
    "node --test --test-name-pattern='a b' --import=\"./x y.mjs\" 'tests/own/*.mjs' tests/own/it's.mjs",
  );
  assert.deepEqual(partCommand(quoted.own, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    '--test-name-pattern=a b',
    '--import=./x y.mjs',
    'tests/own/*.mjs',
    "tests/own/it's.mjs",
  ]);
  const whole = partCommand(split('node --test "it\'s" \'a"b\'').own, options);
  assert.deepEqual(whole.argv.slice(-2), ["it's", 'a"b']);
});

test('an expanded name with a quote and a dollar sign reaches the argv as it is', () => {
  const expand = () => ["tests/beta/a'$b.mjs", 'tests/beta/c d.mjs'];
  const [beta] = split('node --test "tests/**/*.mjs"', { expand }).siblings;
  assert.deepEqual(partCommand(beta.part, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    "tests/beta/a'$b.mjs",
    'tests/beta/c d.mjs',
  ]);
  assert.throws(() => split('npx mocha "tests/**/*.mjs"', { expand }), /cannot quote/);
});

test('a one-step part of another runner keeps single quotes for POSIX sh and double quotes for cmd.exe', () => {
  const { own } = split("npx mocha --grep='ab' 'tests/own/*.js'");
  assert.deepEqual(partCommand(own, options), { shell: "npx mocha --grep='ab' 'tests/own/*.js'" });
  assert.deepEqual(partCommand(own, { ...options, cmd: true }), { shell: 'npx mocha --grep="ab" "tests/own/*.js"' });
  const known = { known: ['a'], excludeSpan: "--skip '<ids>'" };
  assert.deepEqual(partCommand(own, { ...known, cmd: true }), {
    shell: `npx mocha --grep="ab" "tests/own/*.js" --skip '^a$'`,
  });
});

test('cmd.exe gets double quotes in a Node step and the runner step of a split part, and no other step', () => {
  const { own } = split("npm run build 'x' && node --test --test-name-pattern='s' 'tests/own/*.mjs'");
  assert.deepEqual(partCommand(own, { ...options, cmd: true }), {
    shell: `npm run build 'x' && node --test --test-reporter=tap --test-name-pattern="s" "tests/own/*.mjs"`,
  });
  assert.deepEqual(partCommand(own, options), {
    shell: "npm run build 'x' && node --test --test-reporter=tap --test-name-pattern='s' 'tests/own/*.mjs'",
  });
  const whole = split("npm test 'x'", { marked: true });
  assert.deepEqual(partCommand(whole.own, { ...options, cmd: true }), { shell: "npm test 'x'" });
  const mixed = split(`npx mocha 'a' "it's" && echo 'b'`, { marked: true });
  assert.deepEqual(partCommand(mixed.own, { ...options, cmd: true }), { shell: `npx mocha 'a' "it's" && echo 'b'` });
});

test('partCommand adds no skip pattern to a Node runner without Known Failures', () => {
  const { own } = split('node --test tests/own/a.mjs');
  assert.deepEqual(partCommand(own, options), {
    argv: ['node', '--test', '--test-reporter=tap', 'tests/own/a.mjs'],
  });
});

test('readTap drops the number and dash of a result however they are spaced', () => {
  const { results } = readTap('ok  7 - a\nok 12 - b\nok 13  - c\nok 1 - d\re\r');
  assert.deepEqual(
    results.map((result) => result.title),
    ['a', 'b', 'c', 'd\re'],
  );
});

test('readTap adds up the plan lines and reads a plan only at the start of a line', () => {
  assert.equal(readTap('ok 1 - a\n1..1\nok 1 - b\n1..1').complete, true);
  assert.equal(readTap('# range 1..5\nok 1 - a\n1..1').complete, true);
  const ten = Array.from({ length: 10 }, (_, i) => `ok ${i + 1} - t`);
  assert.equal(readTap([...ten, '1..10'].join('\n')).complete, true);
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

test('traceReport covers no ID from a passing own result that isForeign names, and still lists its failures', () => {
  const pass = (title) => ({ title, passed: true, failed: false, top: true });
  const fail = (title) => ({ title, passed: false, failed: true, top: true });
  const isForeign = (title) => title === '[R3-04] shared';
  const files = [{ own: true, results: [pass('[R3-01] own'), pass('[R3-04] shared'), fail('[R3-04] shared')] }];
  assert.deepEqual(traceReport({ ids: ['R3-01', 'R3-04'], files, known: [], isForeign }), {
    code: 1,
    lines: ['unlisted failing test: [R3-04] shared', 'no passing test for: R3-04'],
  });
  assert.deepEqual(
    traceReport({ ids: ['R3-04'], files: [{ own: true, results: [pass('[R3-04] own')] }], known: [], isForeign }),
    {
      code: 0,
      lines: ['Traceability: pass - 1 IDs'],
    },
  );
});

test('a part is direct only when it is the one step of the line', () => {
  const lone = split('node --test tests/own/a.mjs tests/beta/b.mjs');
  assert.equal(lone.own.direct, true);
  assert.equal(lone.siblings[0].part.direct, true);
  const around = split('npm run lint && node --test tests/own/a.mjs tests/beta/b.mjs');
  assert.equal(around.own.direct, false);
  assert.equal(around.siblings[0].part.direct, false);
});

test('a whole one-step Node line reads a single-quoted span with spaces as one word, and each gap once', () => {
  const { own } = split("node --test  --test-name-pattern='a b'   tests/own/c.mjs  'tests/own/d e.mjs'", {
    marked: true,
  });
  assert.deepEqual(partCommand(own, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    '--test-name-pattern=a b',
    'tests/own/c.mjs',
    'tests/own/d e.mjs',
  ]);
});

test('a split Node part still starts the file written after an empty quoted word', () => {
  const { own } = split('node --test "" tests/own/a.mjs');
  const argv = partCommand(own, options).argv;
  assert.deepEqual(argv.slice(0, 3), ['node', '--test', '--test-reporter=tap']);
  assert.equal(argv.at(-1), 'tests/own/a.mjs');
  assert.equal(
    argv.slice(3).some((word) => word.includes('"')),
    false,
  );
});

test('a whole one-step Node line reads a single-quoted span that holds a double quote and spaces as one word', () => {
  const { own } = split("node --test 'a \"b  c'  d", { marked: true });
  assert.deepEqual(partCommand(own, options).argv, ['node', '--test', '--test-reporter=tap', 'a "b  c', 'd']);
});

test('a whole one-step Node line with an unclosed double quote is still read, and the words before it reach the runner', () => {
  const { own } = split('node --test --test-name-pattern=x "tests/own/a b', { marked: true });
  assert.deepEqual(partCommand(own, options).argv.slice(0, 4), [
    'node',
    '--test',
    '--test-reporter=tap',
    '--test-name-pattern=x',
  ]);
});

test('a marked Node line whose last file name follows an unclosed double quote still starts that file name whole', () => {
  const { own } = split('node --test "tests/own/a.mjs', { marked: true });
  assert.ok(partCommand(own, options).argv.includes('tests/own/a.mjs'));
});

test('cmd.exe writes a single-quoted word as a double-quoted one and keeps single quotes inside double quotes', () => {
  const mocha = (suite) => partCommand(split(suite).own, { ...options, cmd: true });
  assert.deepEqual(mocha(`npx mocha --grep='ab' "tests/own/*.js"`), {
    shell: 'npx mocha --grep="ab" "tests/own/*.js"',
  });
  assert.deepEqual(mocha(`npx mocha --grep="a 'b' c" "tests/own/*.js"`), {
    shell: `npx mocha --grep="a 'b' c" "tests/own/*.js"`,
  });
  assert.equal(mocha(`npx mocha --grep="x"'ab' "tests/own/*.js"`).shell, 'npx mocha --grep="xab" "tests/own/*.js"');
});

test('cmd.exe changes only the runner step of a split part with other steps around it', () => {
  const { own } = split("npm run build --mode='x' && npx mocha 'tests/own/*.js' && echo --note='z'");
  assert.deepEqual(partCommand(own, { ...options, cmd: true }), {
    shell: `npm run build --mode='x' && npx mocha "tests/own/*.js" && echo --note='z'`,
  });
});

test('a name that no quoting fits reaches the argv of a Node part as it is', () => {
  const expand = () => ["tests/beta/a'$b.mjs", 'tests/beta/c d.mjs', 'tests/beta/e"f.mjs'];
  const [beta] = split('node --test "tests/**/*.mjs"', { expand }).siblings;
  assert.deepEqual(partCommand(beta.part, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    "tests/beta/a'$b.mjs",
    'tests/beta/c d.mjs',
    'tests/beta/e"f.mjs',
  ]);
});

test('a part keeps the order of written paths and expanded names, and a part with a step after it is not direct', () => {
  const expand = () => ['tests/beta/a"b.mjs', 'tests/beta/c d.mjs'];
  const [beta] = split('node --test tests/beta/x.mjs "tests/**/*.mjs" tests/beta/y.mjs', { expand }).siblings;
  assert.deepEqual(partCommand(beta.part, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    'tests/beta/x.mjs',
    'tests/beta/a"b.mjs',
    'tests/beta/c d.mjs',
    'tests/beta/y.mjs',
  ]);
  const after = split('node --test tests/own/a.mjs tests/beta/b.mjs && npm run after');
  assert.equal(after.own.direct, false);
  assert.equal(after.siblings[0].part.direct, false);
});

test('a single-quoted name pattern with two spaces reaches the argv of a Node part whole', () => {
  const { own } = split("node --test --test-name-pattern='sum  adds' tests/own/a.mjs");
  assert.deepEqual(partCommand(own, options).argv, [
    'node',
    '--test',
    '--test-reporter=tap',
    '--test-name-pattern=sum  adds',
    'tests/own/a.mjs',
  ]);
});

test('cmd.exe joins adjacent quoted spans and leaves an unpaired quote, a quote inside a span, and an open span', () => {
  const mocha = (word) => partCommand(split(`npx mocha ${word} "tests/own/*.js"`).own, { ...options, cmd: true }).shell;
  assert.equal(mocha(`--grep='a''b'`), 'npx mocha --grep="ab" "tests/own/*.js"');
  assert.equal(mocha(`--grep=''`), 'npx mocha --grep="" "tests/own/*.js"');
  assert.equal(mocha(`tests/own/it's.mjs`), `npx mocha tests/own/it's.mjs "tests/own/*.js"`);
  assert.equal(mocha(`--grep='a"b'`), `npx mocha --grep='a"b' "tests/own/*.js"`);
  assert.equal(mocha(`--grep="a b`), 'npx mocha --grep="a b "tests/own/*.js"');
});

test('cmd.exe leaves a single-quoted span inside an open double-quoted span as written', () => {
  const { own } = split(`npm run x && node --test tests/own/a.mjs --test-name-pattern="x 'y'`);
  assert.deepEqual(partCommand(own, { ...options, cmd: true }), {
    shell: `npm run x && node --test --test-reporter=tap tests/own/a.mjs --test-name-pattern="x 'y'`,
  });
});

test('cmd.exe joins a double-quoted span to the double-quoted span before it also when the later one is open', () => {
  const { own } = split(`npm run x && node --test tests/own/a.mjs --test-name-pattern="a""b`);
  assert.deepEqual(partCommand(own, { ...options, cmd: true }), {
    shell: `npm run x && node --test --test-reporter=tap tests/own/a.mjs --test-name-pattern="ab`,
  });
});

const result = (title, status, extra = {}) => ({
  title,
  passed: status === 'ok',
  failed: status === 'not ok',
  ...extra,
});

test('readTap reads the file a location line names, only from the block of its own result', () => {
  const tap = [
    'not ok 1 - a',
    '  ---',
    "  location: 'C:\\\\repo\\\\it''s.test.mjs:12:3'",
    '  ...',
    'not ok 2 - b',
    '  ---',
    '  error: x',
    '  ...',
    'not ok 3 - c',
  ].join('\n');
  assert.deepEqual(
    readTap(tap).results.map((entry) => entry.location),
    ["C:\\repo\\it's.test.mjs", null, null],
  );
});

test('readRuns lists failing tests that are no Known Failure and covers a parent of listed ones', () => {
  const text = [
    '    not ok 1 - [R1-04] nested',
    '    ok 2 - fine',
    'not ok 1 - group',
    '    not ok 1 - old',
    'not ok 2 - holder of old',
    'not ok 3 - [Q-a-b] named',
    '1..3',
  ].join('\n');
  const { tests, failing, unnamed } = readRuns([{ status: 1, text }], ['old']);
  assert.equal(tests, 3);
  assert.equal(unnamed, false);
  assert.deepEqual(
    failing.map(({ title, id, covered }) => [title, id, covered]),
    [
      ['[R1-04] nested', 'R1-04', false],
      ['group', null, true],
      ['holder of old', null, false],
      ['[Q-a-b] named', 'Q-a-b', false],
    ],
  );
});

test('readRuns calls a failed command unnamed when it names no failing test but a Known one', () => {
  assert.equal(readRuns([{ status: 1, text: 'lint broke' }], []).unnamed, true);
  assert.equal(readRuns([{ status: 1, text: 'not ok 1 - old' }], ['old']).unnamed, true);
  assert.equal(readRuns([{ status: 0, text: 'ok 1 - a' }], []).unnamed, false);
});

test('aloneRuns selects IDs per file, runs a file whole for a test without one, and skips covered tests', () => {
  const tests = [
    { id: 'R1-01', covered: false, paths: ['b'] },
    { id: 'R1-01', covered: false, paths: ['b'] },
    { id: 'R1-02', covered: false, paths: ['b', 'a'] },
    { id: null, covered: false, paths: ['a'] },
    { id: null, covered: true, paths: ['c'] },
  ];
  assert.deepEqual(aloneRuns(tests), [
    { path: 'a', ids: ['R1-02'], whole: true },
    { path: 'b', ids: ['R1-01', 'R1-02'], whole: false },
  ]);
});

test('judge passes a reported pass, or a silent pass of a whole file, and breaks everything else', () => {
  const runs = new Map([
    ['whole', { status: 0, whole: true, results: [result('other', 'ok')] }],
    ['ids', { status: 0, whole: false, results: [result('p', 'ok'), result('f', 'not ok'), result('f', 'ok')] }],
  ]);
  const of = (title, ...paths) => ({ title, id: null, paths });
  const verdict = judge(
    [of('p', 'ids'), of('f', 'ids'), of('gone', 'ids'), of('gone', 'whole'), of('p', 'never'), of('p', 'ids', 'never')],
    runs,
  );
  assert.deepEqual(
    verdict.alone.map(({ title, path }) => [title, path]),
    [
      ['p', 'ids'],
      ['gone', 'whole'],
      ['p', 'ids'],
    ],
  );
  assert.deepEqual(
    verdict.breaks.map(({ title, path }) => [title, path]),
    [
      ['f', 'ids'],
      ['gone', 'ids'],
      ['p', 'never'],
    ],
  );
});

test('report orders the passes by itself, fix commits, and breaks, and counts the breaks', () => {
  const entry = (title) => ({ path: 'x.test.mjs', title, id: null });
  const lines = report({
    tests: 4,
    breaks: [entry('b')],
    alone: [entry('a')],
    unnamed: true,
    fixCommits: ['Fix commit: 1 x'],
    folder: 'f',
  });
  assert.deepEqual(lines, [
    'Gate suites: full',
    'Suite: fail - 1 failing',
    'Passed by itself: x.test.mjs - a',
    'Fix commit: 1 x',
    'Break: x.test.mjs - b',
    'Break: the full suite failed and named no failing test',
    'Suite results: f',
  ]);
  assert.equal(
    report({ tests: 4, breaks: [], alone: [], unnamed: false, fixCommits: [], folder: 'f' })[1],
    'Suite: pass - 4 tests',
  );
});

test('stepCommands keeps the shell changes before each step and leaves a line it cannot cut', () => {
  assert.deepEqual(stepCommands('lint && cd tools && export A=1 && node --test && echo done 2>&1'), [
    'lint',
    'cd tools && export A=1 && node --test',
    'cd tools && export A=1 && echo done 2>&1',
  ]);
  for (const line of ['a || b && c', 'a; b && c', '(a && b)', "a --grep 'x && y'", 'cd x && cd y']) {
    assert.deepEqual(stepCommands(line), [line]);
  }
});

test('mergeResults lets the last result of a title win and keeps whose result it was', () => {
  const files = [
    { own: true, results: [result('a', 'not ok'), result('b', 'ok')] },
    { own: false, results: [result('s', 'not ok'), result('quiet', 'not ok')] },
  ];
  const [own, sibling] = mergeResults({
    files,
    alone: [[result('a', 'ok'), result('s', 'ok'), result('b', 'not ok'), result('new', 'ok')]],
    passed: ['quiet'],
    rerun: [[result('a', 'not ok')]],
  });
  const shape = (group) => group.results.map(({ title, passed, failed }) => [title, passed, failed]);
  assert.deepEqual(shape(own), [
    ['a', false, true],
    ['b', false, true],
    ['new', true, false],
  ]);
  assert.deepEqual(shape(sibling), [
    ['s', true, false],
    ['quiet', false, false],
  ]);
});

test('rerunResult drops a passing break, adds a new failing test, and leaves out a Known Failure', () => {
  const suite = { head: 'h', breaks: [{ path: 'a.test.mjs', title: 'old', id: null }], unnamed: false };
  const run = (text, status) => [{ path: 'a.test.mjs', whole: true, status, text }];
  const passed = rerunResult(suite, run('ok 1 - old\n1..1\n', 0), []);
  assert.deepEqual([passed.suite.breaks, passed.tests, passed.failed], [[], 1, 0]);
  const other = rerunResult(suite, run('ok 1 - old\nnot ok 2 - new\nnot ok 3 - known\n1..3\n', 1), ['known']);
  assert.deepEqual(other.suite.breaks, [{ path: 'a.test.mjs', title: 'new', id: null }]);
  assert.deepEqual([other.tests, other.failed], [3, 1]);
  const lost = rerunResult(suite, run('1..0\n', 1), []);
  assert.deepEqual([lost.suite.breaks.length, lost.suite.unnamed], [1, true]);
});

test('readTap takes a location only from a whole location line inside the block of its result', () => {
  const at = (...lines) => readTap(['not ok 1 - t', ...lines].join('\n')).results[0].location;
  const block = (line) => at('  ---', line, '  ...');
  assert.equal(block("  location: '/p/a.mjs:12:34' "), '/p/a.mjs');
  assert.equal(block("  location: '/p/v:1:2/a.mjs:3:4'"), '/p/v:1:2/a.mjs');
  assert.equal(block("  location: '/p/a.mjs:1:1' and more"), null);
  assert.equal(block("  note location: '/p/a.mjs:1:1'"), null);
  assert.equal(at('  diagnostic', "  location: '/p/a.mjs:1:1'"), null);
  assert.equal(at('  ---', '  code: 1', '  ...', "  location: '/p/a.mjs:1:1'"), null);
  assert.equal(at('  ---', '  code: 1'), null);
});

test('readTap reads a location in single, double, or backtick quotes, and unescapes only the quote and the backslash', () => {
  const at = (line) => readTap(['not ok 1 - t', '  ---', line, '  ...'].join('\n')).results[0].location;
  assert.equal(at("  location: '/p/a.mjs:1:1'"), '/p/a.mjs');
  assert.equal(at('  location: "/p/a.mjs:1:1"'), '/p/a.mjs');
  assert.equal(at('  location: `/p/a.mjs:1:1`'), '/p/a.mjs');
  assert.equal(at('  location: "/p/it\'s.mjs:1:1"'), "/p/it's.mjs");
  assert.equal(at('  location: `/p/a"b.mjs:1:1`'), '/p/a"b.mjs');
  assert.equal(at('  location: "/p/a\\"b.mjs:1:1"'), '/p/a"b.mjs');
  assert.equal(at("  location: '/p/a\\'b.mjs:1:1'"), "/p/a'b.mjs");
  assert.equal(at('  location: "/p/a\'\'b.mjs:1:1"'), "/p/a''b.mjs");
  assert.equal(at("  location: 'C:\\\\repo\\\\a.mjs:1:1'"), 'C:\\repo\\a.mjs');
  assert.equal(at('  location: "C:\\temp\\new.mjs:1:1"'), 'C:\\temp\\new.mjs');
  assert.equal(at('  location: "/p/a.mjs:1:1\''), null);
  assert.equal(at("  location: '/p/a.mjs:1:1`"), null);
});

test('readTap finds a location that follows other keys of its block', () => {
  const text = [
    'not ok 1 - first',
    '  ---',
    "  location: '/p/first.mjs:1:1'",
    '  ...',
    'not ok 2 - second',
    '  ---',
    '  duration_ms: 1',
    '',
    "  location: '/p/second.mjs:2:2'",
    '  ...',
  ].join('\n');
  assert.equal(readTap(text).results[1].location, '/p/second.mjs');
});

const failingOf = (...lines) => readRuns([{ status: 1, text: lines.join('\n') }], ['known']).failing;

test('a scenario ID is read only from the start of a title, with a rule number of any length', () => {
  assert.equal(failingOf('not ok 1 - [R12-3] x')[0].id, 'R12-3');
  assert.equal(failingOf('not ok 1 - see [R1-1]')[0].id, null);
});

test('a parent is covered only without an ID and with failing nested tests that are all listed', () => {
  const parent = (title, ...nested) => failingOf(...nested, `not ok 9 - ${title}`).at(-1).covered;
  assert.equal(parent('p', '    not ok 1 - c'), true);
  assert.equal(parent('[R1-1] p', '    not ok 1 - c'), false);
  assert.equal(parent('p', '    ok 1 - c'), false);
  assert.equal(parent('p', '    not ok 1 - c', '    not ok 2 - known'), false);
});

test('one unnamed failed command among passing ones makes the run unnamed', () => {
  const runs = [
    { status: 1, text: '' },
    { status: 0, text: 'ok 1 - a' },
  ];
  assert.equal(readRuns(runs, []).unnamed, true);
  assert.equal(
    rerunResult(
      { breaks: [] },
      runs.map((run) => ({ ...run, path: 'p' })),
      [],
    ).suite.unnamed,
    true,
  );
});

test('stepCommands keeps each kind of shell change before the steps after it', () => {
  for (const change of ['pushd a', 'set X=1', 'source env.sh', '. env.sh']) {
    assert.deepEqual(stepCommands(`${change} && npm test`), [`${change} && npm test`], change);
  }
  const commands = stepCommands('npm run a &&  cd b && npm test').map((command) => command.trim());
  assert.deepEqual(commands, ['npm run a', 'cd b && npm test']);
});

test('stepCommands cuts around quoted joiners and never around a background command', () => {
  for (const quoted of ['node -e "a;b"', "node -e 'a;b'"]) {
    assert.deepEqual(stepCommands(`${quoted} && npm test`), [quoted, 'npm test']);
  }
  const line = 'npm run a & npm run b && npm test';
  assert.deepEqual(stepCommands(line), [line]);
});

test('stepCommands cuts a line whose & is quoted for a shell that reads escaped quotes', () => {
  // A POSIX shell reads two words, `a">` and `&"b`: the `>` and the `&` are both text.
  const quoted = String.raw`echo "a\">""&\"b"`;
  assert.deepEqual(stepCommands(`${quoted} && npm test`), [quoted, 'npm test']);
});

test('the files of a split part are words only, however a path token is spaced', () => {
  const token = { text: 'tests/own/a.mjs', raw: 'tests/own/a.mjs  tests/own/b.mjs' };
  const lenient = { ok: true, prefix: [{ raw: 'node' }, { raw: '--test' }], paths: [token], before: '', after: '' };
  const { own } = splitSuite(lenient, { suite: 'x', active: ['tests/own'], others: [] });
  assert.deepEqual(own.files, ['tests/own/a.mjs', 'tests/own/b.mjs']);
});

test('judge breaks only the file that reports the failure, even when another file passes the title', () => {
  const run = (status, results) => ({ status, whole: false, results });
  const runs = new Map([
    ['a', run(1, [{ title: 't', passed: false, failed: true }])],
    ['b', run(0, [{ title: 't', passed: true, failed: false }])],
    ['c', run(0, [])],
  ]);
  for (const paths of [
    ['a', 'b'],
    ['a', 'c'],
  ]) {
    assert.deepEqual(judge([{ title: 't', id: null, paths }], runs), {
      breaks: [{ path: 'a', title: 't', id: null }],
      alone: [],
    });
  }
});

const rerun = (breaks, ...runs) =>
  rerunResult(
    { breaks },
    runs.map((lines) => ({ path: 'p', whole: true, status: 0, text: lines.join('\n') })),
    ['known'],
  );

test('rerunResult counts only the leaf tests that passed or failed', () => {
  assert.equal(rerun([], ['    ok 1 - child', 'ok 1 - parent', 'ok 2 - later # SKIP']).tests, 1);
});

test('rerunResult counts a test that failed in any run once, and never a Known Failure', () => {
  assert.equal(rerun([], ['not ok 1 - t'], ['ok 1 - t']).failed, 1);
  assert.equal(rerun([], ['not ok 1 - known']).failed, 0);
});

test('rerunResult lists each open break once and drops one whose whole file passed without it', () => {
  const open = { path: 'p', title: 't', id: null };
  assert.equal(rerun([open], ['not ok 1 - t']).suite.breaks.length, 1);
  assert.equal(rerun([], ['not ok 1 - t'], ['not ok 1 - t']).suite.breaks.length, 1);
  assert.deepEqual(rerun([open], ['ok 1 - other']).suite.breaks, []);
});

test('report fails for a named break alone, and breakLines gives no line without a break', () => {
  const lines = report({
    tests: 3,
    breaks: [{ path: 'p', title: 't' }],
    alone: [],
    unnamed: false,
    fixCommits: [],
    folder: 'f',
  });
  assert.equal(lines[1], 'Suite: fail - 1 failing');
  assert.deepEqual(breakLines({ breaks: [], unnamed: false }), []);
});

const passing = { title: 't', passed: true, failed: false };
const failing = { title: 't', passed: false, failed: true };
const skipped = { title: 't', passed: false, failed: false };
const merged = (files, later) =>
  mergeResults({ files: [{ own: false, results: files }], alone: [], passed: [], rerun: [later] });

test('mergeResults takes no result from a skipped test and keeps a failure of the same file', () => {
  const [own, other] = merged([], [skipped]);
  assert.deepEqual([own.results, other.results], [[], []]);
  assert.equal(merged([], [failing, passing])[0].results[0].failed, true);
});

test('mergeResults leaves a skipped entry skipped when its title passes later', () => {
  const [own, other] = merged([skipped], [passing]);
  assert.deepEqual(other.results, [{ ...skipped, own: false }]);
  assert.deepEqual(own.results, [{ ...passing, own: true, later: true }]);
});

test('cmdQuotes writes paired single-quoted spans in double quotes and keeps every other span', () => {
  assert.equal(cmdQuotes("node --test 'a $b/`c`.mjs' 'x/*.mjs'"), 'node --test "a $b/`c`.mjs" "x/*.mjs"');
  assert.equal(cmdQuotes(`run "it's" 'say "hi"' don't`), `run "it's" 'say "hi"' don't`);
  assert.equal(cmdQuotes(`--grep="x"'ab'`), '--grep="xab"');
});

test('splitSuite keeps the paths no Oracle holds in the own part, in line order, and marks that part', () => {
  const run = (suite, files) => split(suite, { others: [], expand: files && (() => files) }).own;
  const script = run('node tools/run.mjs tests/own');
  assert.deepEqual([script.text, script.outside], ['node tools/run.mjs tests/own', true]);
  const both = run('node --test "tests/**/*.mjs"', ['tests/own/a.mjs', 'tests/unit/b.mjs']);
  assert.deepEqual([both.files, both.outside], [['tests/own/a.mjs', 'tests/unit/b.mjs'], true]);
  const beside = run('node --test "tests/**/*.mjs"', ['tests/unit/b.mjs']);
  assert.deepEqual([beside.files, beside.outside], [['tests/**/*.mjs'], true]);
  assert.equal(run('node --test "tests/**/*.mjs"', ['tests/own/a.mjs']).outside, undefined);
  assert.equal(run('node --test tests/own').outside, undefined);
});

test('countsInside takes a title an Oracle file holds, or its ID when no other test file holds the title', () => {
  const counts = (inside, outside) => countsInside('[R3-02] a "b"', 'R3-02', { inside, outside });
  const title = String.raw`test("[R3-02] a \"b\"")`;
  const template = 'test(`[R3-02] a ${b}`)';
  assert.equal(counts([title], [title]), false);
  assert.equal(counts([template], []), true);
  assert.equal(counts([template], [title]), false);
  assert.equal(counts(['[R3-01] other'], []), false);
  assert.equal(counts([], [title]), false);
});

test('traceReport asks counts about a passing own result before it covers its ID', () => {
  const passed = { title: '[R3-01] t', passed: true, failed: false };
  const files = [{ own: true, results: [passed] }];
  const traced = (counts) => traceReport({ ids: ['R3-01'], files, known: [], counts });
  assert.equal(traced(() => false).code, 1);
  assert.equal(traced((found, id) => found === passed && id === 'R3-01').code, 0);
});

test('splitSuite marks an own part unlocated only for an unexpanded path above the active Oracle', () => {
  const own = (suite, active = ['tests/own'], expand = undefined) =>
    splitSuite(readSuite(suite, { exists: () => true }), { suite, active, others, expand }).own;
  for (const path of ['tests', './tests/', '"tests/**/*.mjs"']) {
    assert.equal(own(`node --test ${path}`).unlocated, true, path);
  }
  assert.equal(own('node --test tests/own/a.mjs tests').unlocated, true);
  assert.equal(own('node --test "tests/**/*.mjs"', ['tests/own'], () => []).unlocated, true);
  for (const path of ['tests/own', './tests/own/', '"tests/own/**/*.mjs"', 'tests/own/a.mjs']) {
    assert.equal(own(`node --test ${path}`).unlocated, undefined, path);
  }
  assert.equal(own('node --test tests', ['tests', 'tests/own']).unlocated, undefined);
  const listed = own('node --test "tests/**/*.mjs"', ['tests/own'], () => ['tests/own/a.mjs', 'tests/unit/b.mjs']);
  assert.equal(listed.unlocated, undefined);
});

const names = (count) => Array.from({ length: count }, (_, index) => `tests/beta/${'x'.repeat(100)}-${index}.mjs`);
const expandedPart = (suite, files) => split(suite, { expand: () => files }).siblings[0].part;
const argvSize = (argv) => argv.join(' ').length;

test('partChain keeps a part that fits as one command, and runs a longer direct part in batches below the limit', () => {
  const few = expandedPart('node --test "tests/**/*.mjs"', names(2));
  assert.deepEqual(partChain(few, options), { chain: [[partCommand(few, options)]] });

  const files = names(700);
  const { chain } = partChain(expandedPart('node --test "tests/**/*.mjs"', files), { ...options, known: ['old'] });
  assert.equal(chain.length, 1);
  assert.equal(chain[0].length > 2, true);
  const head = ['node', '--test', '--test-skip-pattern=^old$', '--test-reporter=tap'];
  for (const { argv } of chain[0]) {
    assert.deepEqual(argv.slice(0, head.length), head);
    assert.equal(argvSize(argv) < 32767, true);
  }
  assert.deepEqual(
    chain[0].flatMap(({ argv }) => argv.slice(head.length)),
    files,
  );
});

test('partChain batches only the runner step of a shell part, with each other step and written path once', () => {
  const files = names(200);
  const suite = 'npm run lint && node --test tests/beta/a.mjs "tests/**/*.mjs" tests/beta/z.mjs && npm run after';
  const { chain } = partChain(expandedPart(suite, files), options);
  assert.deepEqual([chain[0], chain.at(-1)], [[{ shell: 'npm run lint' }], [{ shell: 'npm run after' }]]);
  assert.equal(chain.length, 3);
  assert.equal(chain[1].length > 1, true);
  const head = 'node --test --test-reporter=tap ';
  for (const { shell } of chain[1]) {
    assert.equal(shell.startsWith(head), true);
    assert.equal(shell.length < 8191, true);
  }
  assert.deepEqual(
    chain[1].flatMap(({ shell }) => shell.slice(head.length).split(' ')),
    ['tests/beta/a.mjs', ...files, 'tests/beta/z.mjs'],
  );
});

test('partChain appends the exclude span to each batch of another runner, and passes on a stop', () => {
  const part = expandedPart('npx mocha "tests/**/*.mjs"', names(200));
  const { chain } = partChain(part, { known: ['old'], excludeSpan: '--skip "<regex>"' });
  assert.equal(chain.length, 1);
  assert.equal(chain[0].length > 1, true);
  assert.equal(
    chain[0].every(({ shell }) => shell.startsWith('npx mocha ') && shell.endsWith(' --skip "^old$"')),
    true,
  );
  assert.deepEqual(partChain(part, { ...options, known: ['old'] }), { stop: 'cannot exclude a Known Failure' });
});

test('directBatches gives one batch for a short list, and keeps each file once and in order in a long one', () => {
  assert.deepEqual(directBatches(['node', '--test'], ['a.mjs', 'b.mjs']), [['a.mjs', 'b.mjs']]);
  const files = names(700);
  const batches = directBatches(['node', '--test'], files);
  assert.equal(batches.length > 2, true);
  assert.equal(
    batches.every((batch) => argvSize(['node', '--test', ...batch]) < 32767),
    true,
  );
  assert.deepEqual(batches.flat(), files);
});

test('a path above any one active Oracle entry, not all of them, is unlocated', () => {
  const suite = 'node --test tests';
  const existing = readSuite(suite, { exists: () => true });
  const ownOf = (active) => splitSuite(existing, { suite, active, others }).own;
  assert.equal(ownOf(['tests/own', 'spec/own']).unlocated, true);
  assert.deepEqual([ownOf([]).unlocated, ownOf([]).outside], [undefined, true]);
});

const chainOf = (suite, files, settings = options) => partChain(split(suite, { expand: () => files }).own, settings);
// Own files whose names are `length` characters long.
const ownFile = (index, length = 100) => `tests/own/${String(index).padStart(4, '0')}`.padEnd(length, 'x');
const ownFiles = (count) => Array.from({ length: count }, (_, index) => ownFile(index));

test('partChain runs each step of a shell part as a command of its own, before and after the batches', () => {
  const suite = 'npm run a && npm run b && npx mocha "tests/**/*.mjs" && npm run c && npm run d';
  for (const files of [ownFiles(2), ownFiles(200)]) {
    const commands = chainOf(suite, [...files, 'tests/beta/b.mjs']).chain.map((group) => group[0].shell);
    assert.deepEqual(
      [...commands.slice(0, 2), ...commands.slice(3)],
      ['npm run a', 'npm run b', 'npm run c', 'npm run d'],
    );
  }
});

// A step with parentheses cannot be cut from its line, so such a line is one command when it fits.
const UNCUT = 'echo (done)';

test('a part with only written paths stays one command however long it is', () => {
  const suite = `npx mocha ${ownFiles(100).join(' ')} && ${UNCUT}`;
  const { own } = split(suite);
  assert.deepEqual(partChain(own, options), { chain: [[{ shell: suite }]] });
});

test('directBatches gives an item too long for any batch one of its own, with no empty batch', () => {
  const huge = 'x'.repeat(40000);
  assert.deepEqual(directBatches(['node'], [huge, 'a']), [[huge], ['a']]);
});

const unknownFile = (outside, title = '[R3-02] totals 0') =>
  countsInside(title, 'R3-02', { inside: ['test("[R3-02] x")'], outside: [outside] });

test('an outside text that can give the title stops a result of an unknown file', () => {
  for (const outside of [
    "test('[R3-02] totals 0', f)",
    'test(`[R3-02] totals ${n}`, f)',
    "test('[R3-02] totals ' + n, f)",
    "test.each('[R3-02] totals %s', f)",
    'test(`[R3-02] {name}`, f)',
    "const tag = '[R3-02]';",
    '// [R3-02] totals   \r\nmore',
    '[R3-02] other\n[R3-02] totals',
  ]) {
    assert.equal(unknownFile(outside), false, outside);
  }
});

test('a longer outside title or another comment does not stop a result of an unknown file', () => {
  for (const outside of ["test('[R3-02] totals 0 of a list', f)", '// see [R3-02] for why', '[R3-01] totals 0']) {
    assert.equal(unknownFile(outside), true, outside);
  }
  assert.equal(unknownFile(String.raw`test("[R3-02] a \"b\"")`, '[R3-02] a "c"'), false);
  assert.equal(unknownFile("test('[R3-02] totals 1', f)"), true);
});

const at = (location, passed) => ({ title: 't', passed, failed: !passed, location });
const mergedAt = (full, later) =>
  mergeResults({ files: [{ own: true, results: full }], alone: [], passed: [], rerun: [later] })[0].results;

test('mergeResults replaces only a result of the same title and location', () => {
  assert.deepEqual(mergedAt([at('/a', false), at('/b', false)], [at('/b', true)]), [
    { ...at('/a', false), own: true },
    { ...at('/b', true), own: true },
  ]);
  assert.deepEqual(mergedAt([at('/a', false)], [at('/b', true)]), [
    { ...at('/a', false), own: true },
    { ...at('/b', true), own: true, later: true },
  ]);
});

test('mergeResults lets the title decide when a side has no location', () => {
  for (const [full, later] of [
    [null, '/b'],
    ['/a', null],
  ]) {
    assert.deepEqual(mergedAt([at(full, false)], [at(later, true)]), [{ ...at(full, true), own: true }]);
  }
});

const reported = { ...options, reporter: 'file:///r.mjs' };

test('partCommand starts a Node runner step with the given reporter, directly and through a shell', () => {
  assert.deepEqual(partCommand(direct('node --test a.mjs'), reported), {
    argv: ['node', '--test', '--test-reporter=file:///r.mjs', 'a.mjs'],
  });
  const chained = { steps: ['lint', 'node --test a.mjs'], runnerAt: 1, direct: false };
  assert.deepEqual(partCommand(chained, reported), {
    shell: 'lint && node --test --test-reporter=file:///r.mjs a.mjs',
  });
});

test('partCommand keeps the tap reporter in a step under the permission model', () => {
  for (const option of ['--permission', '--experimental-permission']) {
    const step = `node ${option} --test a.mjs`;
    assert.equal(partCommand(direct(step), reported).argv.includes('--test-reporter=tap'), true, option);
    const chained = { steps: ['lint', step], runnerAt: 1, direct: false };
    assert.equal(partCommand(chained, reported).shell.includes('--test-reporter=tap'), true, option);
  }
});

test('readTap reads the started file only from the last line of the block of its result', () => {
  const block = (...lines) => readTap(['ok 1 - t', '  ---', ...lines, '  ...'].join('\n')).results[0];
  const both = block("  location: '/p/h.mjs:1:1'", "  started: '/p/a.mjs'");
  assert.deepEqual([both.location, both.started], ['/p/h.mjs', '/p/a.mjs']);
  assert.equal(block('  started: "C:\\\\repo\\\\it\'s.mjs"').started, "C:\\repo\\it's.mjs");
  assert.equal(block("  started: '/p/a.mjs'", '  duration_ms: 1').started, null);
  assert.equal(block('  duration_ms: 1').started, null);
  assert.equal(readTap('ok 1 - t').results[0].started, null);
});

test('mergeResults replaces only a result of the same title, location, and started file, and keeps the file', () => {
  const from = (entry, started) => ({ ...entry, location: '/h.mjs', ...(started ? { started } : {}) });
  const shape = ([own, other]) => [...own.results, ...other.results].map((entry) => [entry.failed, entry.started]);
  assert.deepEqual(shape(merged([from(failing, '/a.mjs')], [from(passing, '/b.mjs')])), [
    [false, '/b.mjs'],
    [true, '/a.mjs'],
  ]);
  assert.deepEqual(shape(merged([from(failing, '/a.mjs')], [from(passing, '/a.mjs')])), [[false, '/a.mjs']]);
  assert.deepEqual(shape(merged([from(failing, '/a.mjs')], [from(passing)])), [[false, '/a.mjs']]);
});

test('judge takes a silent pass of a whole file only when it passed a test other than the file itself', () => {
  const path = 'tests/own/h.test.mjs';
  const passes = (...results) => {
    const runs = new Map([[path, { status: 0, whole: true, results }]]);
    return judge([{ title: 't', id: null, paths: [path] }], runs).alone.length;
  };
  assert.equal(passes(result('another', 'ok')), 1);
  assert.equal(passes(), 0);
  assert.equal(passes(result(path, 'ok')), 0);
  assert.equal(passes(result('tests\\own\\h.test.mjs', 'ok')), 0);
  assert.equal(passes(result('/repo/tests/own/h.test.mjs', 'ok')), 0);
});

const facts = (extra) => ({
  located: { test: false, inOracle: false, text: () => 'export const check = (title) => test(title);' },
  started: null,
  oracleOnly: false,
  later: false,
  inside: () => ["check('[R3-02] a')"],
  outside: () => [],
  other: () => [],
  ...extra,
});
const counted = (extra = {}) => resultCounts('[R3-02] a', 'R3-02', facts(extra));
const gives = () => ["check('[R3-02] a')"];

test('resultCounts lets a located test file decide before the started file', () => {
  const located = (inOracle) => ({ test: true, inOracle, text: () => '' });
  assert.equal(counted({ located: located(true), started: { inOracle: false } }), true);
  assert.equal(counted({ located: located(false), started: { inOracle: true }, oracleOnly: true }), false);
});

test('resultCounts never counts a started file outside the Oracle', () => {
  assert.equal(counted({ started: { inOracle: false }, oracleOnly: true }), false);
  assert.equal(counted({ started: { inOracle: false } }), false);
});

test('resultCounts counts a started Oracle file unless the located file can give the title', () => {
  const started = { inOracle: true };
  const located = (inOracle) => ({ test: false, inOracle, text: () => '// [R3-02] a' });
  assert.equal(counted({ started, oracleOnly: true, later: true, located: located(false) }), true);
  assert.equal(counted({ started, located: located(true) }), true);
  assert.equal(counted({ started, located: located(false) }), false);
  assert.equal(counted({ started, outside: gives }), true);
  assert.equal(counted({ started, inside: () => [] }), false);
});

test('resultCounts takes the unknown-file rule without a started file', () => {
  assert.equal(counted({ oracleOnly: true, outside: gives }), true);
  assert.equal(counted({ oracleOnly: true, later: true, outside: gives }), false);
  assert.equal(counted(), true);
  assert.equal(counted({ outside: () => ['// [R3-02] a'] }), false);
  assert.equal(counted({ other: gives }), false);
});

test('countsInside lets another outside file give a title only from a quoted ID', () => {
  const counts = (text) => countsInside('[R3-02] a', 'R3-02', { inside: ['[R3-02]'], outside: [], other: [text] });
  for (const text of ["'[R3-02] a'", '"[R3-02] a"', '`[R3-02] ${name}`', "'\\[R3-02] a'"]) {
    assert.equal(counts(text), false, text);
  }
  for (const text of ['// [R3-02] a', '[R3-02] a', "'see [R3-02] a'", "'[R3-02] b'"]) {
    assert.equal(counts(text), true, text);
  }
});
