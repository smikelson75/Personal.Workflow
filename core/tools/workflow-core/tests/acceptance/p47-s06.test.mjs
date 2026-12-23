import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const PLAN_FILE = '.workflow/plans/calc/plan.md';
const UNIT_SUITE = 'tests/unit/total.test.mjs';

// A `// old-error: <rule> <message>` comment is what the synthetic lint script reports as an error on that line.
const SHADOW = { rule: 'no-shadow', message: "'total' is already declared in the upper scope" };
const UNUSED = { rule: 'no-unused-vars', message: "'spare' is assigned a value but never used" };
const marker = ({ rule, message }) => ` // old-error: ${rule} ${message}`;

// The synthetic formatter removes blank lines and trailing spaces, so line numbers move when it runs.
const suiteLines = ({ withErrors }) => [
  'import assert from "node:assert/strict";',
  '',
  '',
  'import { test } from "node:test";',
  'import { total } from "../../src/total.mjs";',
  '',
  `const first = (total) => total;${withErrors ? marker(SHADOW) : ''}`,
  '',
  `const spare = 1;${withErrors ? marker(UNUSED) : ''}`,
  'test("total", () => { assert.equal(first(total(1, 2)), 3); });   ',
];
const suiteText = (options) => `${suiteLines(options).join('\n')}\n`;

// Line numbers in the formatted suite: SHADOW stands on line 4 (7 before), UNUSED on line 5 (9 before).
const SHADOW_ENTRY = `  - ${UNIT_SUITE}:4 ${SHADOW.rule} - ${SHADOW.message}`;
const UNUSED_ENTRY = `  - ${UNIT_SUITE}:5 ${UNUSED.rule} - ${UNUSED.message}`;

const DECISIONS =
  '- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code';
const FIX_DECISION = 'fix each line under Old lint fixes without changing what an assertion checks';

const GATE_BODY = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
mkdirSync('reports', { recursive: true });
writeFileSync(cfg.payload.log, 'native gate log\\n');
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

// The synthetic lint script. A rule named in the file outside the repository is no longer reported.
const lintBody = (stateFile) => `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const operation = argv[0];
const paths = argv.slice(argv.indexOf('--') + 1);
const { settled } = JSON.parse(readFileSync(${JSON.stringify(stateFile)}, 'utf8'));
const files = paths.filter((p) => p.endsWith('.mjs') && existsSync(p));
const format = (text) =>
  text.split('\\n').map((l) => l.replace(/ +$/, '')).filter((l) => l !== '').join('\\n') + '\\n';
const errors = [];
const unformatted = [];
for (const file of files) {
  if (operation !== 'check') writeFileSync(file, format(readFileSync(file, 'utf8')));
  const text = readFileSync(file, 'utf8');
  if (format(text) !== text) unformatted.push(file);
  text.split('\\n').forEach((line, i) => {
    const found = /\\/\\/ old-error: (\\S+) (.+?) *$/.exec(line);
    if (found && !settled.includes(found[1])) errors.push({ file, line: i + 1, rule: found[1], message: found[2] });
  });
}
console.log(JSON.stringify({ files, errors, unformatted, exceptions: [], settings: [], cause: null }));
process.exit(errors.length + unformatted.length === 0 ? 0 : 2);
`;

function git(dir, args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function setupFixture({ withErrors = true, lintConfig = true } = {}) {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p47-s06-'));
  const gateFile = join(extDir, 'gate.json');
  const stateFile = join(extDir, 'lint.json');
  writeFileSync(stateFile, JSON.stringify({ settled: [] }));
  writeFileSync(
    gateFile,
    JSON.stringify({
      exitCode: 2,
      payload: {
        files: ['src/total.mjs'],
        unitSuites: [UNIT_SUITE],
        counts: { killed: 1, survived: 1 },
        survivors: [
          {
            id: 'src/total.mjs:2:10:Arith',
            file: 'src/total.mjs',
            line: 2,
            mutator: 'Arith',
            status: 'survived',
            diff: 'a - b',
          },
        ],
        cause: null,
        log: 'reports/m.log',
      },
    }),
  );

  // The script under test makes commits of its own.
  git(repo.dir, ['config', 'user.name', 't']);
  git(repo.dir, ['config', 'user.email', 't@t']);

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Calc\nStack: fake-stack, acme-stack\n');
  repo.write('src/total.mjs', 'export function total(a, b) {\n  return a + b;\n}\n');
  repo.write(UNIT_SUITE, suiteText({ withErrors }));
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);
  if (lintConfig) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintBody(stateFile));
  const baseSha = repo.commit('base');

  const plan = [
    '# Calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: gate P04',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P04 slices',
    '',
    '| Card | Title | Status |',
    '| --- | --- | --- |',
    '| S01 | First slice | completed |',
    '',
  ].join('\n');
  repo.write(PLAN_FILE, plan);
  repo.write(
    PHASE_FILE,
    [
      '# P04 - Core',
      '',
      '- **Outcome:** Calc works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test`',
      '  - tag: `[R1-01]`',
      '  - count: `pass`',
      '  - assert: `assert`',
      '- **Gate:**',
      '  - suite: `node --test "tests/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - First slice',
      '',
      '- **Kind:** build',
      '- **Goal:** First slice',
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      `- **Files:** edit \`src/total.mjs\`; edit \`${UNIT_SUITE}\``,
      '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  const env = { ...process.env, FAKE_GATE_CFG: gateFile };
  delete env.WORKFLOW_HOME;

  return {
    plan,
    run(args) {
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    },
    // Makes the lint script stop reporting one rule, as when that error is gone from the suite.
    settle(rule) {
      writeFileSync(stateFile, JSON.stringify({ settled: [rule] }));
    },
    read(rel) {
      return readFileSync(join(repo.dir, rel), 'utf8');
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

const output = (res) => `stdout: ${res.stdout}\nstderr: ${res.stderr}`;
const lastLine = (text) => text.trimEnd().split(/\r?\n/).at(-1);

// The lines of one Card of the phase file.
function cardLines(phaseText, id) {
  const card = phaseText.split(/^## /m).find((part) => part.startsWith(`${id} - `));
  assert.ok(card, `no Card ${id} in the phase file`);
  return card.split(/\r?\n/);
}

const startingWith = (card, start) => card.filter((line) => line.startsWith(start));

// The sub-bullets of the one `Old lint fixes` field of a Card.
function oldFixes(card) {
  assert.deepEqual(startingWith(card, '- **Old lint fixes'), ['- **Old lint fixes:**']);
  const subs = [];
  for (let i = card.indexOf('- **Old lint fixes:**') + 1; /^\s+- /.test(card[i] ?? ''); i += 1) subs.push(card[i]);
  return subs;
}

const roundRow = (id, round, status) => `| ${id} | Kill P04 mutation survivors, round ${round} | ${status} |`;

test('[R195-15] the round 1 fix Card names the old lint errors of its unit suite', () => {
  const fx = setupFixture();
  try {
    const res = fx.run(['open', 'calc', 'P04']);

    assert.equal(res.status, 3, output(res));
    assert.equal(lastLine(res.stdout), 'Dispatch: S02', output(res));
    const card = cardLines(fx.read(PHASE_FILE), 'S02');
    assert.deepEqual(oldFixes(card), [SHADOW_ENTRY, UNUSED_ENTRY]);
    const decisions = startingWith(card, '- **Decisions:**');
    assert.deepEqual(decisions, [`${DECISIONS}; ${FIX_DECISION}`]);
    assert.equal(
      card[card.indexOf('- **Old lint fixes:**') + 3],
      '- **Confirmed equivalents:** none',
      'the field stands before Confirmed equivalents',
    );
    assert.equal(
      fx.read(PLAN_FILE),
      fx.plan.replace('| S01 | First slice | completed |', `| S01 | First slice | completed |\n${roundRow('S02', 1, 'in progress')}`),
    );
  } finally {
    fx.cleanup();
  }
});

test('[R195-16] the round 2 fix Card names only the old lint error that is still there', () => {
  const fx = setupFixture();
  try {
    const opened = fx.run(['open', 'calc', 'P04']);
    assert.equal(opened.status, 3, output(opened));
    fx.settle(SHADOW.rule);

    const res = fx.run(['fail', 'calc', 'P04', '--reason', 'x']);

    assert.equal(res.status, 3, output(res));
    assert.equal(lastLine(res.stdout), 'Dispatch: S03', output(res));
    const card = cardLines(fx.read(PHASE_FILE), 'S03');
    assert.deepEqual(oldFixes(card), [UNUSED_ENTRY]);
    assert.deepEqual(startingWith(card, '- **Decisions:**'), [`${DECISIONS}; ${FIX_DECISION}`]);
  } finally {
    fx.cleanup();
  }
});

test('[R195-17] without an old lint error or a Lint Config the fix Card is written as before', () => {
  for (const options of [{ withErrors: false }, { lintConfig: false }]) {
    const fx = setupFixture(options);
    try {
      const res = fx.run(['open', 'calc', 'P04']);

      const context = `${JSON.stringify(options)}\n${output(res)}`;
      assert.equal(res.status, 3, context);
      assert.equal(lastLine(res.stdout), 'Dispatch: S02', context);
      const card = cardLines(fx.read(PHASE_FILE), 'S02');
      assert.deepEqual(startingWith(card, '- **Old lint fixes'), [], context);
      assert.deepEqual(startingWith(card, '- **Decisions:**'), [DECISIONS], context);
    } finally {
      fx.cleanup();
    }
  }
});
