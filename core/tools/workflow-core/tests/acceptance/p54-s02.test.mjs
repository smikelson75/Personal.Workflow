import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/work-planner/scripts/card-review.mjs';
const PHASE = '.workflow/plans/calc/phase-05.md';
const PLAN = '.workflow/plans/calc/plan.md';

const UNUSED = 'Modules: src/total.mjs: parseRow is used by no other production file and is not under Made private';
const LOCKED =
  'Modules: src/total.mjs: parseRow is used by tests/calc/a.test.mjs, and no test-fix Card changes that test';
const PRIVATE = 'src/total.mjs: parseRow - S02';

const TOTAL = [
  'export function total(items) {',
  '  return items.reduce((sum, item) => sum + item, 0);',
  '}',
  '',
  'export function parseRow(row) {',
  "  return row.split(',').map(Number);",
  '}',
  '',
].join('\n');

const CALC = "import { total } from '../src/total.mjs';\n\nconsole.log(total([1, 2]));\n";

const UNIT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { parseRow } from '../../src/total.mjs';",
  '',
  "test('a row is read', () => {",
  "  const row = parseRow('1,2');",
  '  assert.deepEqual(row, [1, 2]);',
  '});',
  '',
].join('\n');

const LOCKED_USER = UNIT.replace("test('a row is read'", "test('[R1-09] a row is read'");

const BUILD_CARD = { id: 'S02', kind: 'build' };
const SETUP_CARD = { id: 'S01', kind: 'setup' };
const FIX_CARD = { id: 'S02', kind: 'fix', extra: ['- **Pre-fix:** 1a2b3c4'] };
const TEST_FIX_CARD = {
  id: 'S01',
  kind: 'test-fix',
  extra: ['- **Scope:** assertion', '- **Restores:** R1-09'],
  files: 'none',
  tests: 'tests/calc/a.test.mjs',
};

function cardText(card) {
  const scenarios =
    card.kind === 'setup'
      ? []
      : [
          '- **Scenarios:**',
          `  - R1-${card.id.slice(1)}: Given two items, when the total is asked for, then it is their sum.`,
        ];
  return [
    `## ${card.id} - Slice ${card.id}`,
    '',
    `- **Kind:** ${card.kind}`,
    ...(card.extra ?? []),
    `- **Goal:** Slice ${card.id} works.`,
    '- **Depends on:** none',
    '- **Tier:** junior - pinned',
    ...scenarios,
    `- **Acceptance tests:** \`${card.tests ?? `tests/calc/p05-${card.id.toLowerCase()}.test.mjs`}\``,
    `- **Files:** ${card.files ?? 'edit `src/total.mjs`'}`,
    '- **Patterns:** `.workflow/specs/calc-spec.md:1 - the title line`',
    '- **Decisions:**',
    '  - Print the total.',
    '- **Do not:** add dependencies',
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
  ].join('\n');
}

// `made` is the `Made private` value; null leaves the whole `Modules` line out.
const moduleLines = (made) =>
  made === null ? [] : ['- **Modules:**', `  - Made private: ${made}`, '  - Split: none', '  - Wide, not split: none'];

function phaseText(cards, checked, made) {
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
    ...moduleLines(made),
    `- **Card Check:** ${checked.length} Cards checked (${checked.join(', ')}); 0 faults fixed (none); 0 unresolved`,
    '- **Gate:**',
    '  - suite: `node --test`',
  ];
  return `${header.join('\n')}\n\n${cards.map(cardText).join('\n\n')}\n`;
}

// The base of the scenarios: `calc` P05 with `cards` planned and each checked. `tracked` adds committed files.
// `body` gets `header(made, checked)`, which rewrites the phase header, and `ready(...args)`.
function withBase({ cards = [BUILD_CARD], tracked = {} }, body) {
  const repo = tempRepo();
  const tmp = mkdtempSync(join(tmpdir(), 'p54s02-'));
  try {
    const config = spawnSync('git', ['config', 'core.ignorecase', 'false'], { cwd: repo.dir });
    assert.equal(config.status, 0);
    const ids = cards.map((card) => card.id);
    const rows = ids.map((id) => `| ${id} | Slice ${id} | planned |`);
    const header = (made, checked = ids) => repo.write(PHASE, phaseText(cards, checked, made));
    const committed = {
      [PLAN]: `# calc plan\n\n- Lane: standard\n- Next: phase review P05\n- Oracle: \`tests/calc\`\n\n## P05 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n${rows.join('\n')}\n`,
      '.workflow/specs/calc-spec.md': '# calc spec\n\n### R1 - Totals\n- The total is printed.\n',
      '.workflow/language.md': '# Language\n',
      'src/total.mjs': TOTAL,
      'bin/calc.mjs': CALC,
      'tests/unit/total.test.mjs': UNIT,
      'tests/calc/base.test.mjs': "import { test } from 'node:test';\n\ntest('[R1-00] nothing', () => {});\n",
      ...tracked,
    };
    for (const [path, text] of Object.entries(committed)) repo.write(path, text);
    header('none');
    repo.commit('fixture');
    const run = (args) => {
      const res = repo.run(SCRIPT, args);
      const lines = res.stdout.split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, stderr: res.stderr, lines };
    };
    const report = join(tmp, 'report.txt');
    writeFileSync(report, `Checked: ${ids.join(', ')}\nFaults: none\n`);
    const saved = run(['report', 'calc', 'P05', report, ...ids]);
    assert.equal(saved.status, 0, `report setup failed: ${saved.lines.join('\n')}${saved.stderr}`);
    body({ header, ready: (...extra) => run(['ready', 'calc', 'P05', ...extra]) });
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

test('[R215-01] ready refuses a header with no Modules line, and ready --setup does not look for it', () => {
  withBase({}, (fx) => {
    fx.header(null);
    assertProblem(fx.ready(), 'Modules: line is missing');
  });
  withBase({ cards: [SETUP_CARD, BUILD_CARD] }, (fx) => {
    fx.header(null, ['S01']);
    assertReady(fx.ready('--setup'), 'S01');
  });
});

test('[R215-02] ready wants a function that only an unlocked test uses under Made private', () => {
  withBase({}, (fx) => {
    fx.header(PRIVATE);
    assertReady(fx.ready(), 'S02');
    fx.header('none');
    assertProblem(fx.ready(), UNUSED);
  });
});

test('[R215-03] ready keeps a function that a locked test uses public unless a test-fix Card changes that test', () => {
  const tracked = { 'tests/calc/a.test.mjs': LOCKED_USER };
  withBase({ tracked }, (fx) => {
    assertReady(fx.ready(), 'S02');
    fx.header(PRIVATE);
    assertProblem(fx.ready(), LOCKED);
  });
  withBase({ tracked, cards: [TEST_FIX_CARD, BUILD_CARD] }, (fx) => {
    fx.header(PRIVATE);
    assertReady(fx.ready(), 'S01, S02');
  });
});

test('[R215-04] ready reads no module of a fix Card that has a Pre-fix line', () => {
  withBase({ cards: [FIX_CARD] }, (fx) => {
    assertReady(fx.ready(), 'S02');
  });
});
