import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const PHASE = '.workflow/plans/calc/phase-05.md';
const LIST = '.workflow/slow-tests.json';
const OLD = 'tests/calc/p01-s01.test.mjs';
const SUITE = 'tests/calc/unit/p05-s02.test.mjs';
const OLD_2 = 'tests/calc/p01-s02.test.mjs';
const SUITE_2 = 'tests/calc/unit/p05-s03.test.mjs';
const LIMIT = '- **Move limit:** off - R1 moves every slow test';

const TOTAL = 'export function total(items) {\n  return items.reduce((sum, item) => sum + item, 0);\n}\n';
const CALC = [
  "import { total } from '../src/total.mjs';",
  '',
  'console.log(total(process.argv.slice(2).map(Number)));',
  '',
].join('\n');

// An acceptance case that runs the command.
const commandCase = (id, items, sum) =>
  [
    `test('[${id}] the total of ${items.join(' and ')} is printed', () => {`,
    `  const result = spawnSync(process.execPath, ['bin/calc.mjs', '${items.join("', '")}'], { encoding: 'utf8' });`,
    `  assert.equal(result.stdout, '${sum}\\n');`,
    '  assert.equal(result.status, 0);',
    '});',
    '',
  ].join('\n');

const unitCase = (id, items, sum) =>
  [
    `test('[${id}] the total of ${items.join(' and ')}', () => {`,
    `  const sum = total([${items.join(', ')}]);`,
    `  assert.equal(sum, ${sum});`,
    '});',
    '',
  ].join('\n');

const commandFile = (cases) =>
  [
    "import assert from 'node:assert/strict';",
    "import { spawnSync } from 'node:child_process';",
    "import { test } from 'node:test';",
    '',
    ...cases,
  ].join('\n');

const unitFile = (cases) =>
  [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    "import { total } from '../../../src/total.mjs';",
    '',
    ...cases,
  ].join('\n');

const OLD_CASES = [commandCase('R1-01', [1, 2], 3), commandCase('R1-02', [2, 3], 5), commandCase('R1-03', [4, 5], 9)];

const BUILD = [
  '## S01 - Totals of an empty list',
  '',
  '- **Kind:** build',
  '- **Goal:** An empty list totals 0.',
  '- **Depends on:** none',
  '- **Tier:** junior - pinned',
  '- **Scenarios:**',
  '  - R1-05 (acceptance): Given no item, when the command runs, then it prints 0.',
  '- **Acceptance tests:** `tests/calc/p05-s01.test.mjs`',
  '- **Files:** edit `src/total.mjs`',
  '- **Patterns:** `.workflow/specs/calc-spec.md:1 - the title line`',
  '- **Decisions:**',
  '  - Print the total.',
  '- **Do not:** add dependencies',
  '- **Done when:** written at Phase Review',
  '- **Stop and report if:** a file outside Files must change',
].join('\n');

const moveCard = ({ id, old, suite, moved, stays }) =>
  [
    `## ${id} - Move slow tests of src/total.mjs`,
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    `- **Goal:** The logic cases of \`${old}\` are locked unit cases.`,
    '- **Depends on:** S01',
    '- **Tier:** senior - edits locked tests',
    '- **Moves:**',
    `  - ${old} -> ${suite}: moves ${moved.join(', ')}; stays ${stays}`,
    `- **Restores:** ${[stays, ...moved].join(', ')}`,
    `- **Acceptance tests:** \`${old}\`, \`${suite}\``,
    '- **Files:** none',
    '- **Public functions:**',
    '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs',
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');

const FIRST_MOVE = moveCard({ id: 'S02', old: OLD, suite: SUITE, moved: ['R1-02', 'R1-03'], stays: 'R1-01' });
const SECOND_MOVE = moveCard({ id: 'S03', old: OLD_2, suite: SUITE_2, moved: ['R1-07'], stays: 'R1-06' });

function phaseText(cards, ids, limit) {
  const header = [
    '# P05 - Totals',
    '',
    '- **Outcome:** The calculator prints totals.',
    '- **Covers:** R1',
    '- **Invariants:**',
    '  - ES modules, zero dependencies.',
    '- **Harness:**',
    '  - run: `node --test`',
    '- **Not expressible:** none',
    '- **Planning sweeps:**',
    '  - Locked tests: none',
    '  - Sibling rules: none',
    '  - Path case: none',
    '- **Modules:**',
    '  - Made private: none',
    '  - Split: none',
    '  - Wide, not split: none',
    ...(limit === null ? [] : [limit]),
    `- **Card Check:** ${ids.length} Cards checked (${ids.join(', ')}); 0 faults fixed (none); 0 unresolved`,
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${header.join('\n')}\n\n${cards.join('\n\n')}\n`;
}

const listText = (paths) =>
  `${JSON.stringify({ tests: paths.map((path) => ({ path, state: 'waiting', seconds: 12.5 })) }, null, 2)}\n`;

// The base of the scenarios: `calc` P05 with S01 and the move Card S02 planned and checked, and S03 with `second`.
// `body` gets the repo, `header(limit)`, which rewrites the phase header, and `ready()`.
function withBase({ second = false }, body) {
  const repo = tempRepo();
  const tmp = mkdtempSync(join(tmpdir(), 'p56s04-'));
  try {
    const config = spawnSync('git', ['config', 'core.ignorecase', 'false'], { cwd: repo.dir });
    assert.equal(config.status, 0);
    const ids = second ? ['S01', 'S02', 'S03'] : ['S01', 'S02'];
    const cards = second ? [BUILD, FIRST_MOVE, SECOND_MOVE] : [BUILD, FIRST_MOVE];
    const rows = ids.map((id) => `| ${id} | Slice ${id} | planned |`);
    const header = (limit) => repo.write(PHASE, phaseText(cards, ids, limit));
    const committed = {
      '.workflow/plans/calc/plan.md': `# calc plan\n\n- Lane: standard\n- Next: phase review P05\n- Oracle: \`tests/calc\`\n\n## P05 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
      '.workflow/specs/calc-spec.md': '# calc spec\n\n### R1 - Totals\n- The total is printed.\n',
      '.workflow/language.md': '# Language\n',
      [LIST]: listText(second ? [OLD, OLD_2] : [OLD]),
      'src/total.mjs': TOTAL,
      'bin/calc.mjs': CALC,
      [OLD]: commandFile(OLD_CASES),
      ...(second ? { [OLD_2]: commandFile([commandCase('R1-06', [6, 1], 7), commandCase('R1-07', [7, 1], 8)]) } : {}),
    };
    for (const [path, text] of Object.entries(committed)) repo.write(path, text);
    header(null);
    repo.commit('fixture');
    repo.write(SUITE, unitFile([unitCase('R1-02', [2, 3], 5), unitCase('R1-03', [4, 5], 9)]));
    if (second) repo.write(SUITE_2, unitFile([unitCase('R1-07', [7, 1], 8)]));
    const run = (args) => {
      const res = repo.run(SCRIPT, args);
      const lines = res.stdout.split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, stderr: res.stderr, lines };
    };
    const report = join(tmp, 'report.txt');
    writeFileSync(report, `Checked: ${ids.join(', ')}\nFaults: none\n`);
    const saved = run(['report', 'calc', 'P05', report, ...ids]);
    assert.equal(saved.status, 0, `report setup failed: ${saved.lines.join('\n')}${saved.stderr}`);
    body({ repo, header, ready: () => run(['ready', 'calc', 'P05']) });
  } finally {
    repo.cleanup();
    rmSync(tmp, { recursive: true, force: true });
  }
}

function assertReady(res, ids) {
  assert.deepEqual(res.lines, [`Checkpoint ready: ${ids}`], res.stderr);
  assert.equal(res.status, 0, res.stderr);
}

function assertProblem(res, line) {
  assert.deepEqual(res.lines, [line], res.stderr);
  assert.equal(res.status, 1, res.stderr);
}

test('[R220-09] ready passes a Phase with one move Card, and a second one only with a Move limit line', () => {
  withBase({}, (fx) => {
    assertReady(fx.ready(), 'S01, S02');
  });
  withBase({ second: true }, (fx) => {
    assertProblem(fx.ready(), 'Move Cards: S02, S03 - a Phase has one');
    fx.header(LIMIT);
    assertReady(fx.ready(), 'S01, S02, S03');
  });
});

test('[R220-10] ready refuses a move Card that drops a case or names a file that is not waiting', () => {
  withBase({}, (fx) => {
    fx.repo.write(OLD, commandFile([...OLD_CASES, commandCase('R1-04', [8, 1], 9)]));
    assertProblem(fx.ready(), `Moves: S02: ${OLD} has a case of R1-04 that the Card does not list`);
  });
  withBase({}, (fx) => {
    fx.repo.write(SUITE, unitFile([unitCase('R1-02', [2, 3], 5)]));
    const res = fx.ready();
    // The count problem of R1-03 may stand beside this line.
    assert.ok(res.lines.includes(`Moves: S02: no case of R1-03 in ${SUITE}`), `${res.lines.join('\n')}${res.stderr}`);
    assert.equal(res.status, 1, res.stderr);
  });
  withBase({}, (fx) => {
    rmSync(join(fx.repo.dir, LIST));
    assertProblem(fx.ready(), `Moves: S02: ${OLD} is not waiting in the Slow Test List`);
  });
});
