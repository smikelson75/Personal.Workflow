import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/public-functions.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';

const PARSE_ROW = 'Public only for tests: src/total.mjs: parseRow';
const ROUND_HALF = 'Public but unused: src/total.mjs: roundHalf';

const TOTAL = [
  'export function total(items) {',
  '  return items.reduce((sum, item) => sum + item, 0);',
  '}',
  '',
  'export function parseRow(row) {',
  "  return row.split(',').map(Number);",
  '}',
  '',
  'export function roundHalf(value) {',
  '  return Math.round(value * 2) / 2;',
  '}',
  '',
].join('\n');
const TOTAL_CHANGED = TOTAL.replace('sum + item, 0', 'sum + Number(item), 0');

// Each of these two modules holds an unused export, so a wrongly checked module would print a line.
const RATE = 'export function rate(value) {\n  return value / 10;\n}\n';
const OLD = 'export function oldSum(items) {\n  return items.length;\n}\n';
const OLD_CHANGED = 'export function oldSum(items) {\n  return items.length + 0;\n}\n';
const TAX = 'export function taxOf(value) {\n  return value / 5;\n}\n';

const CALC = [
  "import { total } from '../src/total.mjs';",
  '',
  'process.stdout.write(`${total(process.argv.slice(2).map(Number))}\\n`);',
  '',
].join('\n');

const UNIT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { parseRow, total } from '../../src/total.mjs';",
  '',
  "test('a row is added up', () => {",
  '  const sum = total(parseRow("2,3"));',
  '  assert.equal(sum, 5);',
  '});',
  '',
].join('\n');

const ACCEPTANCE = [
  "import assert from 'node:assert/strict';",
  "import { execFileSync } from 'node:child_process';",
  "import { test } from 'node:test';",
  '',
  "test('[R3-01] prints the total', () => {",
  "  const out = execFileSync(process.execPath, ['bin/calc.mjs', '2', '3'], { encoding: 'utf8' });",
  "  assert.equal(out, '5\\n');",
  '});',
  '',
].join('\n');

const planText = (sha) =>
  [
    '# calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: review P04',
    `- Tests locked: \`${sha}\``,
    '- Oracle: `tests/calc`',
    '',
    '## P04 slices',
    '',
    '| # | Slice | Status |',
    '|---|-------|--------|',
    '| S02 | Totals | completed |',
    '',
  ].join('\n');

const phaseText = ({ phase, files, publics }) =>
  [
    `# ${phase} - calc phase`,
    '',
    '- **Outcome:** calc works',
    '- **Harness:**',
    '  - run: `acme-run`',
    '  - tag: test title starts with `[R3-01]`',
    '',
    '## S02 - Totals',
    '',
    '- **Kind:** build',
    '- **Goal:** sum the items',
    '- **Depends on:** none',
    '- **Acceptance tests:** `tests/calc/p04-s02.test.mjs`',
    `- **Files:** ${files}`,
    '- **Public functions:**',
    ...publics.map((line) => `  - ${line}`),
    '',
  ].join('\n');

const TOTAL_PUBLIC = 'src/total.mjs: total(items) -> number - used by bin/calc.mjs';
const P04 = phaseText({
  phase: 'P04',
  files: 'edit `src/total.mjs`; edit `src/rate.mjs`',
  publics: [TOTAL_PUBLIC],
});
const P04_WITH_TAX = phaseText({
  phase: 'P04',
  files: 'edit `src/total.mjs`; edit `src/rate.mjs`; create `src/tax.mjs`',
  publics: [TOTAL_PUBLIC],
});
const P03 = phaseText({ phase: 'P03', files: 'edit `src/old.mjs`', publics: ['none'] });

const git = (repo, ...args) => execFileSync('git', args, { cwd: repo.dir, encoding: 'utf8' });

// `main` holds the base and the plan; the run is on `workflow/calc-p04`.
function withBranch({ phase = P04, extra = {} }, fn) {
  const repo = tempRepo();
  try {
    repo.write('README.md', 'calc\n');
    repo.write('src/total.mjs', TOTAL);
    repo.write('src/rate.mjs', RATE);
    repo.write('bin/calc.mjs', CALC);
    repo.write('tests/unit/total.test.mjs', UNIT);
    repo.write('tests/calc/p04-s02.test.mjs', ACCEPTANCE);
    for (const [path, text] of Object.entries(extra)) repo.write(path, text);
    const sha = repo.commit('base');
    repo.write('.workflow/plans/calc/plan.md', planText(sha));
    repo.write('.workflow/plans/calc/phase-04.md', phase);
    repo.commit('plan');
    git(repo, 'checkout', '-q', '-b', 'workflow/calc-p04');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function runPhase(repo) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), 'phase', 'calc', 'P04'], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function assertRun(repo, status, expected) {
  const res = runPhase(repo);
  const shown = `status=${res.status}\n${res.stdout}\n${res.stderr}`;
  assert.equal(res.status, status, shown);
  const printed = res.stdout.split(/\r?\n/).filter((line) => line.trim() !== '');
  assert.deepEqual(printed, expected, shown);
}

test('[R214-12] phase prints the hits of the Card modules that the branch changed since main', () => {
  withBranch({}, (repo) => {
    repo.write('src/total.mjs', TOTAL_CHANGED);
    repo.commit('feat: totals');
    assertRun(repo, 0, [PARSE_ROW, ROUND_HALF]);
  });
});

test('[R214-13] phase checks a created module, skips an earlier phase, and stops without main', () => {
  const changed = (repo) => {
    repo.write('.workflow/plans/calc/phase-03.md', P03);
    repo.write('src/old.mjs', OLD_CHANGED);
    repo.commit('feat: old sum');
    repo.write('src/total.mjs', TOTAL_CHANGED);
    repo.write('src/tax.mjs', TAX);
    repo.commit('feat: totals and tax');
  };
  const fixture = { phase: P04_WITH_TAX, extra: { 'src/old.mjs': OLD } };
  withBranch(fixture, (repo) => {
    changed(repo);
    assertRun(repo, 0, ['Public but unused: src/tax.mjs: taxOf', PARSE_ROW, ROUND_HALF]);
  });
  withBranch(fixture, (repo) => {
    changed(repo);
    git(repo, 'branch', '-q', '-D', 'main');
    assertRun(repo, 3, ['public-functions: cannot compare with main']);
  });
});

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

test('[R214-14] the Dispatch section runs the phase verb once and only reports its lines', () => {
  const all = lines(SKILL);
  const start = all.findIndex((line) => line.startsWith('## Dispatch'));
  assert.notEqual(start, -1, `expected a \`## Dispatch\` section in ${SKILL}`);
  const end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  const section = all.slice(start, end === -1 ? all.length : end);
  const hits = section.map(bare).filter((line) => line.startsWith('- Public functions:'));
  assert.equal(hits.length, 1, 'expected exactly one line starting `- Public functions:` in `## Dispatch`');

  const markers = [
    'public-functions.mjs phase <slug> <PNN>',
    'once',
    'last planned Card',
    'Brief',
    'no Review round',
    'no Card',
    'no question',
  ];
  for (const marker of markers) {
    assert.ok(hits[0].includes(marker), `expected the \`- Public functions:\` line to contain \`${marker}\``);
  }
});
