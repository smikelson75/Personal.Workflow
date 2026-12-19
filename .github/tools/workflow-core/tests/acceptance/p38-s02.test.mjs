import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/suite-line.mjs';
const USAGE = 'usage: node suite-line.mjs check <slug> <PNN>\n';
const USABLE_RUN = 'node --test';
const GOOD_SUITE = 'node --test tests/calc/*.test.mjs';
const OK = 'Suite and run lines: ok\n';

function phaseText(suite, { run = USABLE_RUN, marker } = {}) {
  return [
    '# P05 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Harness:**',
    `  - run: \`${run}\``,
    '  - tag: test title starts with `[R3-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    `  - suite: \`${suite}\``,
    ...(marker === undefined ? [] : [`    - deferral: off - ${marker}`]),
    '  - traceability: `node trace.mjs R3-01`',
    '  - mutation: fake-mut (node-esm)',
    '',
  ].join('\n');
}

function withRepo(suite, options, fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-05.md', phaseText(suite, options));
    repo.write('tests/calc/a.test.mjs', 'x\n');
    repo.write('tests/ledger/b.test.mjs', 'x\n');
    repo.write('tests/a.test.mjs', 'x\n');
    repo.write('tests/b.test.mjs', 'x\n');
    repo.write('tools/tests/c.test.mjs', 'x\n');
    repo.write('test/a.test.mjs', 'x\n');
    repo.write('setup.mjs', 'x\n');
    repo.write('setup.cjs', 'x\n');
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const check = (repo) => repo.run(SCRIPT, ['check', 'calc', 'P05']);

function assertFails(res, stdout) {
  assert.equal(res.stdout, stdout);
  assert.equal(res.status, 1);
  assert.equal(res.stderr, '');
}

test('[R170-27] a bare reporter value is not splittable and the corrected line joins it with =', () => {
  const suite = 'node --test --test-reporter tap tests/calc/*.test.mjs tests/ledger/*.test.mjs';
  withRepo(suite, {}, (repo) => {
    assertFails(
      check(repo),
      'Suite line not splittable: tap is not a test path or glob\nCorrected: node --test --test-reporter=tap tests/calc/*.test.mjs tests/ledger/*.test.mjs\n',
    );
  });
});

test('[R170-28] an --import value written without = is corrected', () => {
  withRepo('node --test --import ./setup.mjs tests/calc/*.test.mjs', {}, (repo) => {
    assertFails(
      check(repo),
      'Suite line not splittable: --import value written without =\nCorrected: node --test --import=./setup.mjs tests/calc/*.test.mjs\n',
    );
  });
});

test('[R170-29] a cd step before the runner step has no corrected line, and the rewritten line passes', () => {
  withRepo('cd tools && node --test tests/*.test.mjs', {}, (repo) => {
    const res = check(repo);
    assertFails(res, 'Suite line not splittable: cd step before the runner step\n');
    assert.ok(!res.stdout.includes('Corrected:'));
  });
  withRepo('node --test tools/tests/*.test.mjs', {}, (repo) => {
    const res = check(repo);
    assert.equal(res.stdout, OK);
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
  });
});

test('[R170-30] npm test with a test folder has no test path or glob and no corrected line', () => {
  withRepo('npm test', {}, (repo) => {
    const res = check(repo);
    assertFails(res, 'Suite line not splittable: no test path or glob\n');
    assert.ok(!res.stdout.includes('Corrected:'));
  });
});

test('[R170-31] a deferral marker prints only the Sibling deferral off line and exits 0', () => {
  withRepo('npm test', { marker: 'no test path or glob' }, (repo) => {
    const res = check(repo);
    assert.equal(res.stdout, 'Sibling deferral off: no test path or glob\n');
    assert.ok(!res.stdout.includes('Suite line not splittable:'));
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
  });
});

test('[R170-32] a Harness run command with a bare option value is not usable and is corrected', () => {
  withRepo(GOOD_SUITE, { run: 'npx mocha --reporter tap' }, (repo) => {
    assertFails(
      check(repo),
      'Harness run line not usable: tap is not an option\nCorrected: npx mocha --reporter=tap\n',
    );
  });
});

test('[R170-33] redirects, semicolons, and two runner steps give their reasons and no corrected line', () => {
  const cases = [
    ['node --test tests/a.test.mjs > out.txt', 'only && joins steps'],
    ['node --test tests/a.test.mjs; echo done', 'only && joins steps'],
    ['node --test tests/a.test.mjs && node --test tests/b.test.mjs', '2 runner steps'],
  ];
  for (const [suite, reason] of cases) {
    withRepo(suite, {}, (repo) => {
      const res = check(repo);
      assertFails(res, `Suite line not splittable: ${reason}\n`);
      assert.ok(!res.stdout.includes('Corrected:'));
    });
  }
});

test('[R170-34] an option after a test path is moved to the end of the runner prefix', () => {
  withRepo('node --test tests/calc/*.test.mjs --test-concurrency=1', {}, (repo) => {
    assertFails(
      check(repo),
      'Suite line not splittable: option --test-concurrency=1 after a test path\nCorrected: node --test --test-concurrency=1 tests/calc/*.test.mjs\n',
    );
  });
});

test('[R170-35] -r value without = is corrected to --require=, and the corrected line passes', () => {
  withRepo('node -r ./setup.cjs --test tests/calc/*.test.mjs', {}, (repo) => {
    assertFails(
      check(repo),
      'Suite line not splittable: -r value written without =\nCorrected: node --require=./setup.cjs --test tests/calc/*.test.mjs\n',
    );
  });
  withRepo('node --require=./setup.cjs --test tests/calc/*.test.mjs', {}, (repo) => {
    const res = check(repo);
    assert.equal(res.stdout, OK);
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
  });
});

test('[R170-36] a missing phase file stops with exit 3, and a missing PNN is a usage error', () => {
  const repo = tempRepo();
  try {
    repo.write('README.md', 'x\n');
    repo.commit('fixture');
    const stop = check(repo);
    assert.equal(stop.stdout, 'suite-line: no phase file .workflow/plans/calc/phase-05.md\n');
    assert.equal(stop.status, 3);
    assert.equal(stop.stderr, '');
    const usage = repo.run(SCRIPT, ['check', 'calc']);
    assert.equal(usage.stderr, USAGE);
    assert.equal(usage.status, 2);
    assert.equal(usage.stdout, '');
  } finally {
    repo.cleanup();
  }
});
