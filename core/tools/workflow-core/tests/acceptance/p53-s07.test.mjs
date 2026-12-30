// P53 S07: the `Files` of a mutation fix Card never hold a unit suite inside an `Oracle`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines as repoLines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const SOURCE = 'src/total.mjs';
const LOCKED = 'tests/calc/unit/total.test.mjs';
const SIBLING = 'tests/ledger/unit/rate.test.mjs';
const UNLOCKED = 'tests/unit/total.test.mjs';
const SURVIVORS = 'tests/unit/p04-survivors.test.mjs';
const SURVIVORS_2 = 'tests/unit/p04-survivors-2.test.mjs';
const SUITE_LINE = 'node --test "tests/calc/*.test.mjs" "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
const RECORD_SUBJECT = 'Commit: docs(calc): record P04 mutation round';

// A unit suite that imports src/total.mjs from the folder depth of `path`.
function suiteText(path, title) {
  const up = '../'.repeat(path.split('/').length - 1);
  return [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { total } from '${up}${SOURCE}';`,
    '',
    `test('${title}', () => assert.equal(total([]), 0));`,
    '',
  ].join('\n');
}

const sourceText = (body) => `export function total(items) {\n  return ${body};\n}\n`;

const planText = (slug, oracle, next, baseSha) =>
  [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Lane: standard',
    `- Next: ${next}`,
    `- Tests locked: \`${baseSha}\``,
    `- Oracle: \`${oracle}\``,
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P04 slices',
    '',
    '| ID | Title | Status |',
    '| --- | --- | --- |',
    '| S01 | First slice | completed |',
    '| S02 | Second slice | completed |',
    '',
  ].join('\n');

function phaseText(baseSha) {
  const card = (id, title) => [
    `## ${id} - ${title}`,
    '',
    '- **Kind:** build',
    `- **Goal:** ${title}`,
    '- **Depends on:** none',
    '- **Tier:** senior',
    '- **Review:** none',
    `- **Files:** edit \`${SOURCE}\``,
    `- **Done when:** \`node --test ${LOCKED}\` exits 0`,
    '',
  ];
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R3',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`',
    '  - tag: test title starts with the scenario ID',
    '  - count: `# pass N`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    `  - suite: \`${SUITE_LINE}\``,
    '  - traceability: `node trace.mjs R3`',
    `  - lock: \`git diff --exit-code ${baseSha} -- tests/calc\``,
    '  - mutation: acme-mut (acme-stack)',
    '',
    ...card('S01', 'First slice'),
    ...card('S02', 'Second slice'),
  ].join('\n');
}

// The gate script prints a result with one survivor on a changed line of src/total.mjs and exits 2.
function gateScript(unitSuites, log) {
  const result = {
    files: [SOURCE],
    unitSuites,
    counts: { killed: 40, timeout: 0, survived: 1, noCoverage: 0 },
    survivors: [
      { id: `${SOURCE}:2:1:Arithmetic`, file: SOURCE, line: 2, mutator: 'Arithmetic', status: 'survived', diff: '0' },
    ],
    cause: null,
    log,
  };
  return `console.log(${JSON.stringify(JSON.stringify(result))});\nprocess.exitCode = 2;\n`;
}

// A format run appends a comment to every file it gets, so a formatted file can be seen.
const LINT_SCRIPT = [
  "import { appendFileSync } from 'node:fs';",
  "const files = process.argv.slice(process.argv.indexOf('--') + 1);",
  "if (process.argv[2] === 'format') for (const file of files) appendFileSync(file, '// formatted\\n');",
  'const result = { files, errors: [], unformatted: [], exceptions: [], settings: [], cause: null };',
  'console.log(JSON.stringify(result));',
  '',
].join('\n');

// `calc` P04 on `workflow/calc-p04`, `Oracle` `tests/calc`. `suites` maps a path to its committed text.
function setup({ unitSuites, suites, lint = false, sibling = false }) {
  const outside = mkdtempSync(join(tmpdir(), 'wfp53s07-'));
  const log = join(outside, 'native.log');
  writeFileSync(log, 'native log line\n');
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };
  const read = (rel) => readFileSync(join(repo.dir, rel), 'utf8');

  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: acme-stack\n');
  repo.write('.workflow/language.md', '# Language\n');
  repo.write('.workflow/specs/calc-spec.md', '# calc\n');
  repo.write('mutation.workflow.json', '{"addon": "acme-mut"}\n');
  repo.write('.github/skills/acme-mut/SKILL.md', '# acme-mut\n\n- **Mutation stack:** acme-stack\n');
  repo.write('.github/skills/acme-mut/scripts/mutation-gate.mjs', gateScript(unitSuites, log));
  if (lint) {
    repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
    repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
    repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', LINT_SCRIPT);
  }
  repo.write(SOURCE, sourceText('0'));
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  const baseSha = repo.commit('base');
  git('switch', '-q', '-c', 'workflow/calc-p04');
  repo.write(SOURCE, sourceText('items.reduce((sum, n) => sum + n, 0)'));
  repo.write(PLAN, planText('calc', 'tests/calc', 'gate P04', baseSha));
  repo.write(PHASE, phaseText(baseSha));
  if (sibling) {
    repo.write('.workflow/specs/ledger-spec.md', '# ledger\n');
    repo.write('.workflow/plans/ledger/plan.md', planText('ledger', 'tests/ledger', 'done', baseSha));
  }
  repo.commit('feat(calc): change totals');

  return {
    repo,
    git,
    read,
    exists: (rel) => existsSync(join(repo.dir, rel)),
    run(...args) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      delete env.NODE_TEST_CONTEXT;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, lines, output: `${res.stdout}${res.stderr}` };
    },
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

const lockedOnly = () => ({
  unitSuites: [LOCKED],
  suites: { [LOCKED]: suiteText(LOCKED, '[R3-02] an empty list totals 0') },
});

const lockedAndUnlocked = (unitSuites) => ({
  unitSuites,
  suites: {
    [LOCKED]: suiteText(LOCKED, '[R3-02] an empty list totals 0'),
    [UNLOCKED]: suiteText(UNLOCKED, 'total of none'),
  },
});

// Runs `open` and returns the output lines of it and the lines of the new fix Card S03.
function openRound(fx) {
  const res = fx.run('open', 'calc', 'P04');
  assert.equal(res.status, 3, `open: ${res.output}`);
  assert.equal(res.lines.at(-1), 'Dispatch: S03', res.output);
  const phase = fx.read(PHASE).split(/\r?\n/);
  const start = phase.findIndex((line) => line.startsWith('## S03 - '));
  assert.notEqual(start, -1, 'the phase file has no Card S03');
  return { res, card: phase.slice(start) };
}

function field(card, label) {
  const line = card.find((entry) => entry.startsWith(`- **${label}:**`));
  assert.ok(line !== undefined, `the Card has no ${label} line`);
  return line;
}

function assertDoneWhenNames(card, paths) {
  const line = field(card, 'Done when');
  for (const path of paths) assert.ok(line.includes(path), `expected the Done when to name ${path}: ${line}`);
}

test('[R128-40] the fix Card edits only the unit suite outside the Oracle and runs both suites', () => {
  const fx = setup(lockedAndUnlocked([LOCKED, UNLOCKED]));
  try {
    const { card } = openRound(fx);

    assert.equal(field(card, 'Files'), `- **Files:** edit \`${UNLOCKED}\``);
    assertDoneWhenNames(card, [LOCKED, UNLOCKED]);
  } finally {
    fx.cleanup();
  }
});

function assertOneNewSuite() {
  const fx = setup({ ...lockedOnly(), lint: true });
  try {
    const head = fx.git('rev-parse', 'HEAD');

    const { res, card } = openRound(fx);

    assert.equal(field(card, 'Files'), `- **Files:** create \`${SURVIVORS}\``);
    assertDoneWhenNames(card, [LOCKED, SURVIVORS]);
    assert.equal(fx.exists(SURVIVORS), false, res.output);
    assert.equal(fx.git('rev-parse', 'HEAD'), head, res.output);
    assert.equal(fx.git('status', '--porcelain', '--untracked-files=all'), ` M ${PHASE}\n M ${PLAN}\n`, res.output);
  } finally {
    fx.cleanup();
  }
}

function assertGlobNarrowed() {
  const fx = setup(lockedAndUnlocked(['tests/**/unit/*.test.mjs']));
  try {
    const { card } = openRound(fx);

    assert.equal(field(card, 'Files'), `- **Files:** edit \`${UNLOCKED}\``);
  } finally {
    fx.cleanup();
  }
}

test('[R128-41] with only locked unit suites the fix Card creates one new suite, and a glob keeps the others', () => {
  assertOneNewSuite();
  assertGlobNarrowed();
});

// Opens the round, changes the locked suite `path`, and runs `check`.
function assertLockedChangeReverted(options, path) {
  const fx = setup(options);
  try {
    openRound(fx);
    const before = fx.read(path);
    appendFileSync(join(fx.repo.dir, path), "\ntest('total of none', () => {});\n");

    const res = fx.run('check', 'calc', 'P04');

    assert.equal(res.status, 0, res.output);
    assert.equal(res.lines[0], `Mutation round over: changed ${path} outside unitSuites`, res.output);
    assert.equal(res.lines.at(-1), RECORD_SUBJECT, res.output);
    assert.equal(fx.read(path), before, res.output);
    assert.equal(fx.git('status', '--porcelain', '--untracked-files=all', '--', 'tests'), '');
  } finally {
    fx.cleanup();
  }
}

test('[R128-42] check reverts a change to a locked unit suite of this Plan or of a sibling Plan', () => {
  assertLockedChangeReverted(lockedOnly(), LOCKED);
  const { suites } = lockedOnly();
  assertLockedChangeReverted(
    {
      unitSuites: [LOCKED, SIBLING],
      suites: { ...suites, [SIBLING]: suiteText(SIBLING, '[R1-01] an empty ledger totals 0') },
      sibling: true,
    },
    SIBLING,
  );
});

test('[R128-43] an existing survivors suite makes the fix Card create the next numbered one', () => {
  const { unitSuites, suites } = lockedOnly();
  const existing = "import { test } from 'node:test';\n\ntest('an older case', () => {});\n";
  const fx = setup({ unitSuites, suites: { ...suites, [SURVIVORS]: existing } });
  try {
    const { card } = openRound(fx);

    assert.equal(field(card, 'Files'), `- **Files:** create \`${SURVIVORS_2}\``);
    assert.equal(fx.read(SURVIVORS), existing);
  } finally {
    fx.cleanup();
  }
});

// Markers are compared without backticks.
const bare = (text) => text.replaceAll('`', '');

function assertSkillExitLine() {
  const all = repoLines(SKILL);
  const start = all.findIndex((line) => line.startsWith('## Mutation Fix Rounds'));
  assert.notEqual(start, -1, `expected a \`## Mutation Fix Rounds\` section in ${SKILL}`);
  const end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  const hits = all.slice(start, end === -1 ? all.length : end).filter((line) => line.startsWith('- Exit 3:'));
  assert.equal(hits.length, 1, 'expected exactly one `- Exit 3:` line in `## Mutation Fix Rounds`');
  for (const marker of ['create', 'does not exist', 'left out']) {
    assert.ok(bare(hits[0]).includes(marker), `expected the \`- Exit 3:\` line to contain \`${marker}\``);
  }
}

test('[R150-57] a taken-back new suite that is gone is left out of the check after the Card', () => {
  const fx = setup(lockedOnly());
  try {
    const { card } = openRound(fx);
    const claimsRule = 'with claims only, create no suite and leave its path out of the Done when';
    assert.ok(bare(field(card, 'Decisions')).includes(claimsRule), `expected the Decisions line to hold ${claimsRule}`);
    fx.repo.write(SURVIVORS, suiteText(SURVIVORS, 'total of none'));
    const checked = fx.run('check', 'calc', 'P04');
    assert.equal(checked.status, 4, `check: ${checked.output}`);
    assert.ok(checked.lines.includes('Review: S03'), checked.output);
    rmSync(join(fx.repo.dir, SURVIVORS));

    const res = fx.run('verdict', 'calc', 'P04', '--took-back', `${SURVIVORS} - total of none`);

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Mutation round: Done when failed')),
      [],
      res.output,
    );
    assert.equal(res.lines.at(-1), RECORD_SUBJECT, res.output);
    assertSkillExitLine();
  } finally {
    fx.cleanup();
  }
});
