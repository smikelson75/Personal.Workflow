import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/slow-tests.mjs';
const LIST = '.workflow/slow-tests.json';
const OLD = 'tests/calc/p01-s01.test.mjs';
const OTHER = 'tests/calc/p01-s02.test.mjs';
const KEPT = 'tests/calc/p01-s03.test.mjs';
const SUITE = 'tests/calc/unit/p04-s03.test.mjs';
const REASON = 'connection between two commands';

const ENTRIES = [
  { path: OLD, state: 'waiting', seconds: 12.5 },
  { path: OTHER, state: 'waiting', seconds: 5 },
  { path: KEPT, state: 'waiting', seconds: 4 },
];
const listText = (tests) => `${JSON.stringify({ tests }, null, 2)}\n`;

const specText = `# Behavior Spec - calc

## Requirements

### R1 - calc totals
- Rules:
  - \`node src/cli.mjs <n>...\` prints the total of the numbers.
`;

const planText = (locked) => `# Plan - calc

- Spec: [calc-spec.md](../../specs/calc-spec.md)
- Lane: standard
- Next: fixture repair S03
- Oracle: \`tests/calc\`
- Tests locked: \`${locked}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P04 | Move slow tests | in progress | R1 | [phase-04.md](phase-04.md) |
`;

const PHASE = `# P04 - Move slow tests

- **Outcome:** the logic cases of the totals are in a locked unit suite.
- **Covers:** R1

## S03 - Move slow tests of total

- **Kind:** test-fix
- **Scope:** move
- **Goal:** the logic cases of \`${OLD}\` are in a locked unit suite.
- **Depends on:** none
- **Tier:** senior - edits locked tests
- **Moves:**
  - ${OLD} -> ${SUITE}: moves R1-02, R1-03; stays R1-01
  - ${KEPT}: stays R1-07 - ${REASON}
- **Restores:** R1-01, R1-02, R1-03
- **Acceptance tests:** \`${OLD}\`, \`${SUITE}\`
- **Files:** none
- **Public functions:**
  - src/total.mjs: total(items) -> number - used by src/cli.mjs
`;

const HEADER = `import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
`;
const IMPORT = "import { total } from '../../src/total.mjs';\n";

const commandCase = (id, args, printed) => `
test('[${id}] the command prints the total', () => {
  const run = spawnSync(process.execPath, ['src/cli.mjs', ${args}], { encoding: 'utf8' });
  assert.equal(run.stdout, '${printed}\\n');
});
`;
const logicCase = (id, items, sum) => `
test('[${id}] total adds the items', () => {
  const got = total(${items});
  assert.equal(got, ${sum});
});
`;

const OLD_CASES = {
  'R1-01': commandCase('R1-01', "'1', '2'", 3),
  'R1-02': logicCase('R1-02', '[2, 3]', 5),
  'R1-03': logicCase('R1-03', '[]', 0),
};
const oldText = (ids) => {
  const usesTotal = ids.some((id) => id !== 'R1-01');
  return `${HEADER}${usesTotal ? IMPORT : ''}${ids.map((id) => OLD_CASES[id]).join('')}`;
};
const suiteText = `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { total } from '../../../src/total.mjs';
${OLD_CASES['R1-02']}${OLD_CASES['R1-03']}`;

// The base: a `Tests locked` commit that holds the three old cases and the unit suite, then the old file with the cases
// of `left`. `list` is null for no list file.
function withRepo({ left = ['R1-01'], list = listText(ENTRIES) }, body) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText);
    repo.write('src/total.mjs', 'export const total = (items) => items.reduce((sum, item) => sum + item, 0);\n');
    repo.write(
      'src/cli.mjs',
      "import { total } from './total.mjs';\n\nconsole.log(total(process.argv.slice(2).map(Number)));\n",
    );
    repo.write(OLD, oldText(['R1-01', 'R1-02', 'R1-03']));
    repo.write(OTHER, `${HEADER}${commandCase('R1-04', "'4'", 4)}`);
    repo.write(KEPT, `${HEADER}${commandCase('R1-07', "'7'", 7)}`);
    repo.write(SUITE, suiteText);
    const locked = repo.commit('tests');
    repo.write('.workflow/plans/calc/plan.md', planText(locked));
    repo.write('.workflow/plans/calc/phase-04.md', PHASE);
    if (list !== null) repo.write(LIST, list);
    repo.commit('plan');
    repo.write(OLD, oldText(left));
    body(repo);
  } finally {
    repo.cleanup();
  }
}

const run = (repo, ...args) => repo.run(SCRIPT, args);
const readList = (repo) => readFileSync(join(repo.dir, LIST), 'utf8');

function expectRun(repo, args, status, stdout) {
  const r = run(repo, ...args);
  assert.equal(r.stdout, stdout, `${args.join(' ')}: ${r.stderr}`);
  assert.equal(r.status, status, args.join(' '));
}

test('[R217-23] moved sets the entry of a moved file to moved with its unit suite', () => {
  withRepo({}, (repo) => {
    expectRun(repo, ['moved', 'calc', 'P04', 'S03'], 0, 'Slow tests: 1 moved, 2 waiting\n');
    const written = readList(repo);
    assert.deepEqual(JSON.parse(written), {
      tests: [{ path: OLD, state: 'moved', seconds: 12.5, to: [SUITE] }, ENTRIES[1], ENTRIES[2]],
    });
    expectRun(repo, ['moved', 'calc', 'P04', 'S03'], 0, '');
    assert.equal(readList(repo), written);
  });
});

test('[R217-24] moved refuses a file that still has a moved case and keeps the list', () => {
  withRepo({ left: ['R1-01', 'R1-03'] }, (repo) => {
    const line = `Slow Test List stopped: ${OLD} still has a case of R1-03\n`;
    expectRun(repo, ['moved', 'calc', 'P04', 'S03'], 3, line);
    assert.equal(readList(repo), listText(ENTRIES));
  });
});

test('[R217-25] stays sets the entry of a kept file to stays with its reason', () => {
  withRepo({}, (repo) => {
    expectRun(repo, ['stays', 'calc', 'P04', 'S03'], 0, 'Slow tests: 1 stays, 2 waiting\n');
    assert.deepEqual(JSON.parse(readList(repo)), {
      tests: [ENTRIES[0], ENTRIES[1], { path: KEPT, state: 'stays', seconds: 4, reason: REASON }],
    });
    expectRun(repo, ['list', '--state', 'stays'], 0, `${KEPT} - stays - 4.0s - ${REASON}\n`);
  });
});

test('[R217-26] moved and stays stop without a list, a valid list, the Card, or all arguments', () => {
  withRepo({ list: null }, (repo) => {
    expectRun(repo, ['moved', 'calc', 'P04', 'S03'], 3, 'No Slow Test List\n');
    assert.equal(existsSync(join(repo.dir, LIST)), false);
  });
  withRepo({ list: '{ "tests": [' }, (repo) => {
    expectRun(repo, ['moved', 'calc', 'P04', 'S03'], 2, 'Slow Test List not valid - not valid JSON\n');
    assert.equal(readList(repo), '{ "tests": [');
  });
  withRepo({}, (repo) => {
    const line = 'Slow Test List stopped: no Card S09 in .workflow/plans/calc/phase-04.md\n';
    expectRun(repo, ['stays', 'calc', 'P04', 'S09'], 3, line);
    const r = run(repo, 'moved', 'calc', 'P04');
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.startsWith('usage: node slow-tests.mjs'), r.stderr);
    assert.equal(r.status, 2);
    assert.equal(readList(repo), listText(ENTRIES));
  });
});
