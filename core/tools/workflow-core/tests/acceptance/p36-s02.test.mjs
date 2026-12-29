import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/done-when.mjs';
const USAGE =
  'usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]\n';
const TAP = 'node --test --test-reporter=tap';
const NODE_SUITE =
  'node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"';
const NODE_RUN =
  '`node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`';

// The Node select text for the given IDs, as `own` prints it.
const select = (ids) => `--test-name-pattern="\\[(${ids.join('|')})\\]"`;
const idLine = (ids, path) => `${TAP} ${select(ids)} ${path}`;

function phaseText(number, cards, { suite = NODE_SUITE, run = NODE_RUN } = {}) {
  return [
    `# P${number} - Parser`,
    '',
    '- **Outcome:** the parser reads totals',
    '- **Covers:** R3',
    '- **Harness:**',
    `  - run: ${run}`,
    '  - tag: test title starts with `[R3-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    `  - suite: \`${suite}\``,
    '  - traceability: `node trace.mjs R3-01 R3-02`',
    '  - mutation: fake-mut (node-esm)',
    '',
    ...cards.map((card) => `${card}\n`),
  ].join('\n');
}

// A Card as the phase files write it; optional fields are omitted when undefined.
function card({
  id,
  title = 'Card',
  kind,
  scope,
  depends = 'none',
  scenarios,
  acceptance,
  files = 'none',
  restores,
  adds,
  doneWhen = '`node --test --test-reporter=tap tests/unit/parser.test.mjs` exits 0',
}) {
  return [
    `## ${id} - ${title}`,
    '',
    `- **Kind:** ${kind}`,
    ...(scope === undefined ? [] : [`- **Scope:** ${scope}`]),
    `- **Goal:** ${title} works.`,
    `- **Depends on:** ${depends}`,
    '- **Tier:** junior - one rule',
    ...(scenarios === undefined ? [] : ['- **Scenarios:**', ...scenarios.map((s) => `  - ${s}`)]),
    ...(restores === undefined ? [] : [`- **Restores:** ${restores}`]),
    ...(adds === undefined ? [] : [`- **Adds:** ${adds}`]),
    ...(acceptance === undefined ? [] : [`- **Acceptance tests:** ${acceptance}`]),
    `- **Files:** ${files}`,
    '- **Do not:** commit',
    `- **Done when:** ${doneWhen}`,
    '- **Stop and report if:** same failure after 3 attempts',
  ].join('\n');
}

const S02 = card({
  id: 'S02',
  title: 'Parse totals',
  kind: 'build',
  scenarios: [
    'R3-01: Given a ledger line `1+2`, when the parser runs, then it prints `3`.',
    'R3-02: Given an empty line, when the parser runs, then it exits 1 (failure).',
  ],
  acceptance: '`tests/acceptance/p04-s02.test.mjs`, `tests/acceptance/fixtures/p04-s02/`',
  files: 'edit `src/parser.mjs`; edit `tests/unit/parser.test.mjs`',
});

function withRepo(cards, fn, options = {}) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', cards, options));
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/acceptance/`\n');
    repo.write('.workflow/plans/ledger/plan.md', '# ledger\n\n- Oracle: `tests/ledger/`\n');
    repo.write('tests/acceptance/fixtures/p04-s02/data.json', '{}\n');
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function own(repo, id, slug = 'calc', phase = 'P04') {
  return repo.run(SCRIPT, ['own', slug, phase, id]);
}

function assertPrints(res, stdout) {
  assert.equal(res.status, 0);
  assert.equal(res.stdout, stdout);
  assert.equal(res.stderr, '');
}

function assertStop(res, line) {
  assert.equal(res.status, 3);
  assert.equal(res.stdout, `${line}\n`);
  assert.equal(res.stderr, '');
}

test('[R150-22] own prints the ID line for the acceptance file, then the unit suite line', () => {
  withRepo([S02], (repo) => {
    assertPrints(
      own(repo, 'S02'),
      `${idLine(['R3-01', 'R3-02'], 'tests/acceptance/p04-s02.test.mjs')}\n${TAP} tests/unit/parser.test.mjs\n`,
    );
  });
});

test('[R150-23] own selects the Adds, Restores, or Scenarios IDs in the Card Acceptance tests', () => {
  const verify = card({
    id: 'S03',
    title: 'Totals hold',
    kind: 'verify',
    scenarios: [
      'R3-03: Given 1000 lines, when the parser runs, then it finishes in under 1 s.',
      'R3-04: Given a ledger, when the parser runs, then it holds no `eval`.',
    ],
    acceptance: '`tests/acceptance/p04-s03.test.mjs`',
  });
  const regression = card({
    id: 'S05',
    title: 'Regression for S02',
    kind: 'test-fix',
    scope: 'regression',
    depends: 'S02',
    adds: 'R3-05, R3-06',
    acceptance: '`tests/acceptance/p04-s05.test.mjs`',
  });
  const fixture = card({
    id: 'S06',
    title: 'Fixture repair for S02',
    kind: 'test-fix',
    scope: 'fixture',
    depends: 'S02',
    restores: 'R3-01',
    acceptance: '`tests/acceptance/p04-s02.test.mjs`',
  });
  withRepo([S02, verify, regression, fixture], (repo) => {
    assertPrints(own(repo, 'S03'), `${idLine(['R3-03', 'R3-04'], 'tests/acceptance/p04-s03.test.mjs')}\n`);
    assertPrints(own(repo, 'S05'), `${idLine(['R3-05', 'R3-06'], 'tests/acceptance/p04-s05.test.mjs')}\n`);
    assertPrints(own(repo, 'S06'), `${idLine(['R3-01'], 'tests/acceptance/p04-s02.test.mjs')}\n`);
  });
});

test('[R150-24] own for a review fix Card prints its regression ID line and its unit suite only', () => {
  const regression = card({
    id: 'S10',
    title: 'Regression for review finding',
    kind: 'test-fix',
    scope: 'regression',
    depends: 'S02',
    adds: 'R3-05',
    acceptance: '`tests/acceptance/p04-s10.test.mjs`',
  });
  const fix = card({
    id: 'S11',
    title: 'Review round 1 fix',
    kind: 'fix',
    depends: 'S10',
    restores: 'review - the parser accepts an empty line (R3)',
    files: 'edit `src/parser.mjs`; edit `tests/unit/parser.test.mjs`',
  });
  withRepo([S02, regression, fix], (repo) => {
    assertPrints(
      own(repo, 'S11'),
      `${idLine(['R3-05'], 'tests/acceptance/p04-s10.test.mjs')}\n${TAP} tests/unit/parser.test.mjs\n`,
    );
  });
});

test('[R150-25] own for a review fix Card with no regression case and no suite prints git diff --check', () => {
  const fix = card({
    id: 'S12',
    title: 'Review round 1 fix',
    kind: 'fix',
    restores: 'review - the calc skill names a missing step (R3)',
    files: 'edit `.github/skills/calc/SKILL.md`',
    doneWhen: '`git diff --check HEAD -- .github/skills/calc/SKILL.md` exits 0',
  });
  withRepo([S02, fix], (repo) => {
    assertPrints(own(repo, 'S12'), 'git diff --check HEAD -- .github/skills/calc/SKILL.md\n');
  });
});

test('[R150-26] own for a Triage fix Card prints one line per owner file, sibling file, and whole file', () => {
  const owner = card({
    id: 'S01',
    title: 'Read lines',
    kind: 'build',
    scenarios: ['R1-04: Given a file, when the reader runs, then it prints the lines.'],
    acceptance: '`tests/acceptance/p01-s01.test.mjs`',
    files: 'edit `src/reader.mjs`',
  });
  const fix = card({
    id: 'S14',
    title: 'Triage fix',
    kind: 'fix',
    restores: 'R1-04, R2-02 in `tests/ledger/total.test.mjs`, `tests/integration/run.test.mjs`',
    files: 'edit `src/total.mjs`',
  });
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-01.md', phaseText('01', [owner]));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', [S02, fix]));
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/acceptance/`\n');
    repo.write('.workflow/plans/ledger/plan.md', '# ledger\n\n- Oracle: `tests/ledger/`\n');
    repo.commit('fixture');
    assertPrints(
      own(repo, 'S14'),
      [
        idLine(['R1-04'], 'tests/acceptance/p01-s01.test.mjs'),
        idLine(['R2-02'], 'tests/ledger/total.test.mjs'),
        `${TAP} tests/integration/run.test.mjs`,
        '',
      ].join('\n'),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R150-27] own keeps only Files test files outside every Oracle path of a U+2028 Oracle line', () => {
  const build = card({
    id: 'S02',
    title: 'Parse totals',
    kind: 'build',
    scenarios: ['R3-01: Given a ledger line `1+2`, when the parser runs, then it prints `3`.'],
    acceptance: '`tests/acceptance/p04-s02.test.mjs`',
    files: [
      'edit `tests/unit/a.test.mjs`',
      'edit `tests/cli/b.test.mjs`',
      'edit `tests/unit/helpers.mjs`',
      'edit `tests/acceptance/x.test.mjs`',
      'edit `tests/ledger/y.test.mjs`',
    ].join('; '),
  });
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', [build]));
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/acceptance/`\u2028`tests/ledger/`\n');
    repo.commit('fixture');
    assertPrints(
      own(repo, 'S02'),
      `${idLine(['R3-01'], 'tests/acceptance/p04-s02.test.mjs')}\n${TAP} tests/unit/a.test.mjs tests/cli/b.test.mjs\n`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R150-28] own uses the select text of a non-Node Harness run line, and stops without it', () => {
  const suite = 'npx mocha "test/**/*.spec.js"';
  const build = card({
    id: 'S02',
    title: 'Parse totals',
    kind: 'build',
    scenarios: [
      'R3-01: Given a ledger line `1+2`, when the parser runs, then it prints `3`.',
      'R3-02: Given an empty line, when the parser runs, then it exits 1 (failure).',
    ],
    acceptance: '`test/p04-s02.spec.js`',
  });
  const withSelect = '`npx mocha --grep "<regex of IDs>" "test/**/*.spec.js"`; select `--grep "<ids>"`';
  withRepo(
    [build],
    (repo) => {
      assertPrints(own(repo, 'S02'), 'npx mocha --grep "R3-01|R3-02" test/p04-s02.spec.js\n');
    },
    { suite, run: withSelect },
  );
  withRepo(
    [build],
    (repo) => {
      assertStop(own(repo, 'S02'), 'done-when: no select option on the Harness run line');
    },
    { suite, run: '`npx mocha "test/**/*.spec.js"`' },
  );
});

test('[R150-29] own stops with exit 3 for setup, mutation, unknown, and unowned Cards; bad usage exits 2', () => {
  const setup = card({
    id: 'S05',
    title: 'Set up the parser folder',
    kind: 'setup',
    files: 'create `src/index.mjs`',
    doneWhen: '`node -e "import(\'./src/index.mjs\')"` exits 0',
  });
  const mutation = card({
    id: 'S06',
    title: 'Kill P04 mutation survivors, round 1',
    kind: 'fix',
    restores: 'mutation - round 1 of 3',
    files: 'edit `tests/unit/parser.test.mjs`',
  });
  const unowned = card({
    id: 'S07',
    title: 'Triage fix',
    kind: 'fix',
    restores: 'R9-99',
    files: 'edit `src/parser.mjs`',
  });
  withRepo([S02, setup, mutation, unowned], (repo) => {
    assertStop(own(repo, 'S05'), 'done-when: S05 is a setup Card; name each suite file in its Done when by hand');
    assertStop(own(repo, 'S06'), 'done-when: S06 is a mutation fix Card; mutation-round.mjs writes its Done when');
    assertStop(own(repo, 'S09'), 'done-when: no Card S09 in .workflow/plans/calc/phase-04.md');
    assertStop(own(repo, 'S07'), 'done-when: no Card owns R9-99; write it as R9-99 in its backticked test path');
    const review = repo.run(SCRIPT, ['review', 'calc', 'P04']);
    assert.equal(review.status, 2);
    assert.equal(review.stdout, '');
    assert.equal(review.stderr, USAGE);
    const none = repo.run(SCRIPT, []);
    assert.equal(none.status, 2);
    assert.equal(none.stdout, '');
    assert.equal(none.stderr, USAGE);
  });
});

test('[Q-flat-per-card-test-cost] own output is unchanged when Oracle and sibling Product tests are added', () => {
  withRepo([S02], (repo) => {
    const want = `${idLine(['R3-01', 'R3-02'], 'tests/acceptance/p04-s02.test.mjs')}\n${TAP} tests/unit/parser.test.mjs\n`;
    assertPrints(own(repo, 'S02'), want);
    for (const name of ['one', 'two', 'three']) repo.write(`tests/acceptance/extra-${name}.test.mjs`, '// extra\n');
    repo.write('tests/ledger/extra.test.mjs', '// extra\n');
    repo.commit('more tests');
    const after = own(repo, 'S02');
    assertPrints(after, want);
    assert.ok(!after.stdout.includes('*'));
    assert.ok(!/tests\/acceptance\/?(?=[\s"]|$)/.test(after.stdout));
    assert.ok(!after.stdout.includes('extra'));
    assert.ok(!after.stdout.includes('ledger'));
  });
});

test('[R150-56] own prints a git diff --check path with a typographic double quote in single quotes', () => {
  const fix = card({
    id: 'S12',
    title: 'Review round 1 fix',
    kind: 'fix',
    restores: 'review - the calc notes name a missing step (R3)',
    files: 'edit `src/a\u201Db.md`',
    doneWhen: "`git diff --check HEAD -- 'src/a\u201Db.md'` exits 0",
  });
  withRepo([S02, fix], (repo) => {
    assertPrints(own(repo, 'S12'), "git diff --check HEAD -- 'src/a\u201Db.md'\n");
  });
});
