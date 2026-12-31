// P59 S01: `slow-tests.mjs fill` reads the cases that a completed move Card approved to stay.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { gateRepo, id, phaseText, planText } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const PROGRAM = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';
const OLD = 'tests/calc/p01-s01.test.mjs';
const SUITE = 'tests/calc/unit/p04-s03.test.mjs';

const WAITING = { path: OLD, state: 'waiting', seconds: 39.9 };
const MOVED = { path: OLD, state: 'moved', seconds: 39.9, to: [SUITE] };

const caseId = (number) => id('R7', number);
const title = (number, text) => `[${caseId(number)}] ${text}`;
const MOVED_IDS = `${caseId('01')}, ${caseId('02')}`;
const STAY_IDS = `${caseId('04')}, ${caseId('05')}`;

// The cases that are left in the old file, with their times in the saved run.
const CASES = [
  { title: title('04', 'the command prints a long ledger'), ms: 3400 },
  { title: title('05', 'the command writes the ledger file'), ms: 200 },
];

const moveCard = `
## S03 - Move slow tests of total

- **Kind:** test-fix
- **Scope:** move
- **Goal:** the logic cases of the old file are in a locked unit suite.
- **Depends on:** none
- **Tier:** senior - edits locked tests
- **Moves:**
  - ${OLD} -> ${SUITE}: moves ${MOVED_IDS}; stays ${STAY_IDS}
- **Restores:** ${MOVED_IDS}
- **Acceptance tests:** \`${OLD}\`, \`${SUITE}\`
- **Files:** none
- **Public functions:** none
`;

const buildCard = `
## S01 - Print a total

- **Kind:** build
- **Goal:** the command prints a total.
- **Depends on:** none
- **Tier:** junior - one command
- **Acceptance tests:** \`tests/calc/sum.test.mjs\`
- **Files:** edit \`src/total.mjs\`
- **Public functions:** none
`;

const sliceTable = (phase, rows) =>
  [
    `## ${phase} slices`,
    '',
    '| # | Slice | Status |',
    '|---|-------|--------|',
    ...rows.map(([card, status]) => `| ${card} | work | ${status} |`),
    '',
  ].join('\n');

// The result file of a full run as the reporter of gate-suites.mjs writes it.
function tapText(dir) {
  const path = join(dir, OLD);
  const results = CASES.flatMap((entry, index) => [
    `# Subtest: ${entry.title}`,
    `ok ${index + 1} - ${entry.title}`,
    '  ---',
    `  duration_ms: ${entry.ms}`,
    "  type: 'test'",
    `  location: ${inspect(`${path}:3:1`, { breakLength: Infinity })}`,
    `  started: ${inspect(path, { breakLength: Infinity })}`,
    '  ...',
  ]);
  return ['TAP version 13', ...results, '1..2', '# tests 2', '# pass 2', '# fail 0', ''].join('\n');
}

// A repository in `gate P04` with the move done, the given plan, phase files, and list entry, and a saved full run.
function withRun({ plan, phases, entry }, body) {
  const gate = gateRepo();
  try {
    gate.tests(OLD, CASES);
    gate.tests(SUITE, [{ title: title('01', 'total adds') }, { title: title('02', 'total of none') }]);
    gate.write('.workflow/plans/calc/plan.md', plan);
    for (const [name, text] of Object.entries(phases)) gate.write(`.workflow/plans/calc/${name}`, text);
    gate.write(LIST, `${JSON.stringify({ tests: [entry] }, null, 2)}\n`);
    const head = gate.commit('test(calc): move cases for S03');
    const folder = gate.results();
    mkdirSync(folder, { recursive: true });
    const suite = {
      head,
      command: 'node --test "tests/calc/*.test.mjs"',
      files: [OLD],
      ended: true,
      breaks: [],
      alone: [],
      unnamed: false,
    };
    writeFileSync(join(folder, 'state.json'), `${JSON.stringify({ version: 2, mutation: null, suite, late: null })}\n`);
    writeFileSync(join(folder, 'own-1.tap'), tapText(gate.dir));
    body(gate);
  } finally {
    gate.cleanup();
  }
}

const listText = (gate) => readFileSync(join(gate.dir, LIST), 'utf8');

// Runs `fill calc P04` in the fixture repository, and checks its output and exit code.
function expectFill(gate, stdout) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  const args = [join(repoRoot, PROGRAM), 'fill', 'calc', 'P04'];
  const result = spawnSync(process.execPath, args, { cwd: gate.dir, encoding: 'utf8', env });
  assert.equal(result.stdout.replaceAll('\r\n', '\n'), stdout, result.stderr);
  assert.equal(result.status, 0, result.stderr);
}

const planOfP04 = (status) =>
  `${planText({ oracle: 'tests/calc' })}\n${sliceTable('P04', [
    ['S01', 'completed'],
    ['S03', status],
  ])}`;
const phaseOfP04 = { 'phase-04.md': `${phaseText({})}${buildCard}${moveCard}` };

test('[R217-28] fill sets a waiting file back to moved when every case is approved to stay', () => {
  withRun({ plan: planOfP04('completed'), phases: phaseOfP04, entry: WAITING }, (gate) => {
    expectFill(gate, 'Slow tests: 0 added, 0 waiting\n');
    const written = listText(gate);
    assert.deepEqual(JSON.parse(written), { tests: [MOVED] });

    expectFill(gate, '');
    assert.equal(listText(gate), written);
  });
});

test('[R217-29] fill reads the move Card of a completed Phase, and no Card that is not completed', () => {
  const phases = [
    ['P03', 'completed'],
    ['P04', 'gating'],
  ];
  const plan = `${planText({ oracle: 'tests/calc', phases })}\n${sliceTable('P04', [['S01', 'completed']])}`;
  const files = {
    'phase-03.md': `${phaseText({ phase: 'P03' })}${moveCard}`,
    'phase-04.md': `${phaseText({})}${buildCard}`,
  };
  withRun({ plan, phases: files, entry: MOVED }, (gate) => {
    const before = listText(gate);
    expectFill(gate, '');
    assert.equal(listText(gate), before);
  });

  withRun({ plan: planOfP04('in progress'), phases: phaseOfP04, entry: MOVED }, (gate) => {
    expectFill(gate, 'Slow tests: 1 added, 1 waiting\n');
    assert.deepEqual(JSON.parse(listText(gate)), { tests: [{ path: OLD, state: 'waiting', seconds: 3.6 }] });
  });
});
