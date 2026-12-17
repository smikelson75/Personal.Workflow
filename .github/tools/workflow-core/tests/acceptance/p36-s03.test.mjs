import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';

const HEADER = [
  '# P04 - Parser',
  '',
  '- **Outcome:** the parser reads tokens',
  '- **Covers:** R3',
  '- **Harness:**',
  '  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`',
  '  - tag: test title starts with `[R3-01]`',
  '- **Gate:**',
  '  - suite: `node --test "tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"`',
  '  - traceability: `node trace.mjs --phase-file .workflow/plans/calc/phase-04.md R3-01`',
  '',
];

const PLAN = '# calc\n\n- Oracle: `tests/acceptance/`\n';

const PHASE_01 = [
  '# P01 - Lexer',
  '',
  '- **Gate:**',
  '  - suite: `node --test "tests/acceptance/*.test.mjs"`',
  '',
  '## S01 - Lexer',
  '',
  '- **Kind:** build',
  '- **Goal:** tokens are read',
  '- **Depends on:** none',
  '- **Scenarios:**',
  '  - R1-04: Given an empty line, when `lex` runs, then it prints nothing.',
  '- **Acceptance tests:** `tests/acceptance/p01-s01.test.mjs`',
  '- **Files:** create `src/lexer.mjs`',
  '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R1-04" "tests/acceptance/p01-s01.test.mjs"` exits 0; 1 target test',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

function card(lines) {
  return [...lines, '- **Stop and report if:** same failure after 3 attempts', ''].join('\n');
}

function withRepo(cards, fn) {
  const repo = tempRepo();
  try {
    repo.write(PHASE_FILE, [...HEADER, ...cards.map((c) => c)].join('\n'));
    repo.write('.workflow/plans/calc/phase-01.md', PHASE_01);
    repo.write('.workflow/plans/calc/plan.md', PLAN);
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const before = (repo, id) => repo.run(SCRIPT, ['before', 'calc', 'P04', id]);

test('[R169-01] a build Card prints Pre-Dispatch: fails and only its ID line', () => {
  const s02 = card([
    '## S02 - Parser',
    '',
    '- **Kind:** build',
    '- **Goal:** the parser reads tokens',
    '- **Depends on:** none',
    '- **Scenarios:**',
    '  - R3-01: Given `1 + 2`, when `parse` runs, then it prints `3`.',
    '  - R3-02: Given an empty line, when `parse` runs, then it prints nothing.',
    '- **Acceptance tests:** `tests/acceptance/p04-s02.test.mjs`',
    '- **Files:** edit `src/parser.mjs`; edit `tests/unit/parser.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R3-01|R3-02" "tests/acceptance/p04-s02.test.mjs"` exits 0; 2 target tests',
  ]);
  withRepo([s02], (repo) => {
    const res = before(repo, 'S02');
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'Pre-Dispatch: fails\n' +
        'node --test --test-reporter=tap --test-name-pattern="\\[(R3-01|R3-02)\\]" tests/acceptance/p04-s02.test.mjs\n',
    );
  });
});

test('[R169-02] a review fix Card with a regression dependency and a mutation fix Card print Pre-Dispatch: none', () => {
  const s10 = card([
    '## S10 - Regression',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** regression',
    '- **Goal:** the trailing token case is tested',
    '- **Depends on:** none',
    '- **Adds:** R3-05',
    '- **Acceptance tests:** `tests/acceptance/p04-s10.test.mjs`',
    '- **Files:** none',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R3-05" "tests/acceptance/p04-s10.test.mjs"` exits 0; 1 target test',
  ]);
  const s11 = card([
    '## S11 - Fix the trailing token',
    '',
    '- **Kind:** fix',
    '- **Goal:** the parser keeps a trailing token',
    '- **Depends on:** S10',
    '- **Restores:** review - the parser drops a trailing token',
    '- **Files:** edit `src/parser.mjs`; edit `tests/unit/parser.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\\[(R3-05)\\]" "tests/acceptance/p04-s10.test.mjs"` exits 0 and `node --test --test-reporter=tap "tests/unit/parser.test.mjs"` exits 0',
  ]);
  const s12 = card([
    '## S12 - Kill PNN mutation survivors, round 1',
    '',
    '- **Kind:** fix',
    '- **Goal:** each target survivor is killed',
    '- **Depends on:** none',
    '- **Restores:** mutation - round 1 of 3',
    '- **Files:** edit `tests/unit/parser.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap "tests/unit/parser.test.mjs"` exits 0',
  ]);
  withRepo([s10, s11, s12], (repo) => {
    const review = before(repo, 'S11');
    assert.equal(review.status, 0);
    assert.equal(review.stdout, 'Pre-Dispatch: none\n');
    const mutation = before(repo, 'S12');
    assert.equal(mutation.status, 0);
    assert.equal(mutation.stdout, 'Pre-Dispatch: none\n');
  });
});

test('[R169-03] a Triage fix Card prints Pre-Dispatch: fails and only the Restores line', () => {
  const s14 = card([
    '## S14 - Fix the lexer gap',
    '',
    '- **Kind:** fix',
    '- **Goal:** the lexer test passes',
    '- **Depends on:** none',
    '- **Restores:** R1-04',
    '- **Files:** edit `src/lexer.mjs`; edit `tests/unit/lexer.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R1-04" "tests/acceptance/p01-s01.test.mjs"` exits 0 and `node --test --test-reporter=tap "tests/unit/lexer.test.mjs"` exits 0',
  ]);
  withRepo([s14], (repo) => {
    const res = before(repo, 'S14');
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'Pre-Dispatch: fails\n' +
        'node --test --test-reporter=tap --test-name-pattern="\\[(R1-04)\\]" tests/acceptance/p01-s01.test.mjs\n',
    );
  });
});

test('[R169-04] a verify Card prints Pre-Dispatch: passes and its ID line', () => {
  const s05 = card([
    '## S05 - Parser quality',
    '',
    '- **Kind:** verify',
    '- **Goal:** the parser stays fast',
    '- **Depends on:** none',
    '- **Scenarios:**',
    '  - Q-fast: Given a 1 KB line, when `parse` runs, then it ends within 1 second.',
    '- **Acceptance tests:** `tests/acceptance/p04-s05.test.mjs`',
    '- **Files:** edit `tests/unit/parser.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="Q-fast" "tests/acceptance/p04-s05.test.mjs"` exits 0; 1 target test',
  ]);
  withRepo([s05], (repo) => {
    const res = before(repo, 'S05');
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'Pre-Dispatch: passes\n' +
        'node --test --test-reporter=tap --test-name-pattern="\\[(Q-fast)\\]" tests/acceptance/p04-s05.test.mjs\n',
    );
  });
});

test('[R169-05] a setup Card drops a created test file, and prints none when nothing is left', () => {
  const s06 = card([
    '## S06 - Setup the unit suites',
    '',
    '- **Kind:** setup',
    '- **Goal:** the unit suites run',
    '- **Depends on:** none',
    '- **Files:** edit `tests/unit/a.test.mjs`; create `tests/unit/new.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap tests/unit/a.test.mjs tests/unit/new.test.mjs` exits 0',
  ]);
  const s07 = card([
    '## S07 - Setup the new suite',
    '',
    '- **Kind:** setup',
    '- **Goal:** the new suite runs',
    '- **Depends on:** none',
    '- **Files:** create `tests/unit/new.test.mjs`',
    '- **Done when:** `node --test --test-reporter=tap tests/unit/new.test.mjs` exits 0',
  ]);
  withRepo([s06, s07], (repo) => {
    const some = before(repo, 'S06');
    assert.equal(some.status, 0);
    assert.equal(some.stdout, 'Pre-Dispatch: runs\nnode --test --test-reporter=tap tests/unit/a.test.mjs\n');
    const none = before(repo, 'S07');
    assert.equal(none.status, 0);
    assert.equal(none.stdout, 'Pre-Dispatch: none\n');
  });
});

test('[R169-06] a review fix Card with no regression case prints runs; a test-fix Card and an unknown Card exit 3', () => {
  const s12 = card([
    '## S12 - Fix the skill text',
    '',
    '- **Kind:** fix',
    '- **Goal:** the skill has no trailing space',
    '- **Depends on:** none',
    '- **Restores:** review - the skill line has trailing whitespace',
    '- **Files:** edit `.github/skills/calc/SKILL.md`',
    '- **Done when:** `git diff --check HEAD -- .github/skills/calc/SKILL.md` exits 0',
  ]);
  const s13 = card([
    '## S13 - Repair the fixture',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** assertion',
    '- **Goal:** the assertion matches the spec',
    '- **Depends on:** none',
    '- **Restores:** R3-01',
    '- **Acceptance tests:** `tests/acceptance/p04-s02.test.mjs`',
    '- **Files:** none',
    '- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R3-01" "tests/acceptance/p04-s02.test.mjs"` exits 0; 1 target test',
  ]);
  withRepo([s12, s13], (repo) => {
    const review = before(repo, 'S12');
    assert.equal(review.status, 0);
    assert.equal(review.stdout, 'Pre-Dispatch: runs\ngit diff --check HEAD -- .github/skills/calc/SKILL.md\n');
    const testFix = before(repo, 'S13');
    assert.equal(testFix.status, 3);
    assert.equal(testFix.stdout, 'done-when: S13 is a test-fix Card; Fixture Repair runs it\n');
    const unknown = before(repo, 'S99');
    assert.equal(unknown.status, 3);
    assert.equal(unknown.stdout, `done-when: no Card S99 in ${PHASE_FILE}\n`);
  });
});

test('[R169-09] a setup Card under an npx mocha Harness prints none when only an option is left beside the runner', () => {
  const mochaHeader = HEADER.map((line) => {
    if (line.startsWith('  - run:')) return '  - run: `npx mocha`';
    if (line.startsWith('  - suite:')) return '  - suite: `npx mocha "tests/acceptance/*.test.js" "tests/unit/*.test.js"`';
    return line;
  });
  const s08 = card([
    '## S08 - Setup the mocha suite',
    '',
    '- **Kind:** setup',
    '- **Goal:** the new suite runs',
    '- **Depends on:** none',
    '- **Files:** create `tests/unit/new.test.js`',
    '- **Done when:** `npx mocha tests/unit/new.test.js --exit` exits 0',
  ]);
  withRepo([s08], (repo) => {
    repo.write(PHASE_FILE, [...mochaHeader, s08].join('\n'));
    repo.commit('mocha harness');
    const res = before(repo, 'S08');
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'Pre-Dispatch: none\n');
  });
});

test('[R169-10] a setup Card prints none when only a node test option is left beside the runner', () => {
  const s09 = card([
    '## S09 - Setup the only suite',
    '',
    '- **Kind:** setup',
    '- **Goal:** the new suite runs',
    '- **Depends on:** none',
    '- **Files:** create `tests/unit/new.test.mjs`',
    '- **Done when:** `node --test tests/unit/new.test.mjs --test-only` exits 0',
  ]);
  withRepo([s09], (repo) => {
    const res = before(repo, 'S09');
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'Pre-Dispatch: none\n');
  });
});
