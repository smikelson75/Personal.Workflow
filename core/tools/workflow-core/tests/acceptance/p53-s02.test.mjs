import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/public-functions.mjs';
const USAGE = 'usage: node public-functions.mjs modules <slug> <PNN>';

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

const CALC = "import { total } from '../src/total.mjs';\n\nconsole.log(total([1, 2]));\n";

const UNIT = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { parseRow, total } from '../../src/total.mjs';",
  '',
  "test('a row is added up', () => {",
  "  const sum = total(parseRow('1,2'));",
  '  assert.equal(sum, 3);',
  '});',
  '',
].join('\n');

const planText = (status) =>
  [
    '# calc plan',
    '',
    '- Lane: standard',
    '- Next: phase review P04',
    '- Oracle: `tests/calc`',
    '',
    '## P04 slices',
    '',
    '| # | Slice | Status |',
    '|---|-------|--------|',
    `| S02 | Totals | ${status} |`,
    '',
  ].join('\n');

// The `Modules` header line and the `Public functions` field of a Card that edits `src/total.mjs`, or of one that does
// not.
const moduleFields = (edited) =>
  edited.includes('src/total.mjs')
    ? {
        made: 'src/total.mjs: parseRow, roundHalf - S02',
        offered: ['- **Public functions:**', '  - src/total.mjs: total(items) -> number - used by bin/calc.mjs'],
      }
    : { made: 'none', offered: ['- **Public functions:** none'] };

function phaseText(edited) {
  const { made, offered } = moduleFields(edited);
  return [
    '# P04 - Totals',
    '',
    '- **Outcome:** The calculator prints totals.',
    '- **Covers:** R1',
    '- **Modules:**',
    `  - Made private: ${made}`,
    '  - Split: none',
    '  - Wide, not split: none',
    '- **Gate:**',
    '  - suite: `node --test`',
    '',
    '## S02 - Totals',
    '',
    '- **Kind:** build',
    '- **Goal:** the total is printed.',
    '- **Depends on:** none',
    '- **Tier:** junior - pinned',
    '- **Scenarios:**',
    '  - R1-01: Given two items, when the total is asked for, then it is their sum.',
    '- **Acceptance tests:** `tests/calc/p04-s02.test.mjs`',
    `- **Files:** ${edited.map((path) => `edit \`${path}\``).join('; ')}`,
    ...offered,
    '- **Done when:** written at Phase Review',
    '- **Stop and report if:** a file outside Files must change',
    '',
  ].join('\n');
}

// The base of the scenarios. `tracked` adds or replaces committed files, `untracked` adds files after the commit.
function withBase(options, body) {
  const { tracked = {}, untracked = {}, edited = ['src/total.mjs'], status = 'planned', ignoreCase = false } = options;
  const repo = tempRepo();
  try {
    const config = spawnSync('git', ['config', 'core.ignorecase', String(ignoreCase)], { cwd: repo.dir });
    assert.equal(config.status, 0);
    const committed = {
      '.workflow/plans/calc/plan.md': planText(status),
      '.workflow/plans/calc/phase-04.md': phaseText(edited),
      'src/total.mjs': TOTAL,
      'bin/calc.mjs': CALC,
      'tests/unit/total.test.mjs': UNIT,
      ...tracked,
    };
    for (const [path, text] of Object.entries(committed)) repo.write(path, text);
    repo.commit('fixture');
    for (const [path, text] of Object.entries(untracked)) repo.write(path, text);
    body(repo);
  } finally {
    repo.cleanup();
  }
}

function run(repo, ...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
}

const porcelain = (repo) => spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' }).stdout;
const outLines = (res) => res.stdout.split(/\r?\n/).filter((line) => line !== '');

function assertLines(res, expected) {
  assert.deepEqual(outLines(res), expected, res.stderr);
  assert.equal(res.status, 0, res.stderr);
}

function assertModules(options, expected) {
  withBase(options, (repo) => {
    assertLines(run(repo, 'modules', 'calc', 'P04'), expected);
  });
}

test('[R214-01] modules names the function only tests use and the unused one, and changes nothing', () => {
  withBase({}, (repo) => {
    const before = porcelain(repo);
    assertLines(run(repo, 'modules', 'calc', 'P04'), [PARSE_ROW, ROUND_HALF]);
    assert.equal(porcelain(repo), before);
  });
});

test('[R214-02] a whole use by production counts, and the module, .workflow/, and untracked files do not', () => {
  const whole = [
    "import * as sums from '../src/total.mjs';\n\nconsole.log(sums.total([1, 2]));\n",
    "export * from '../src/total.mjs';\n",
    "const sums = await import('../src/total.mjs');\n\nconsole.log(sums.total([1, 2]));\n",
  ];
  for (const calc of whole) {
    withBase({ tracked: { 'bin/calc.mjs': calc } }, (repo) => {
      const res = run(repo, 'modules', 'calc', 'P04');
      assert.equal(res.stdout, '', `${calc}${res.stderr}`);
      assert.equal(res.status, 0, `${calc}${res.stderr}`);
    });
  }
  const own = `import { roundHalf as half } from './total.mjs';\n\n${TOTAL}\nhalf(1);\n`;
  const use = (path) => `import { roundHalf } from '${path}';\n\nconsole.log(roundHalf(1.2));\n`;
  const ignored = [
    { tracked: { 'src/total.mjs': own } },
    { tracked: { '.workflow/notes/probe.mjs': use('../../src/total.mjs') } },
    { untracked: { 'bin/new.mjs': use('../src/total.mjs') } },
  ];
  for (const options of ignored) assertModules(options, [PARSE_ROW, ROUND_HALF]);
});

test('[R214-03] a file that cannot be read gets a Not checked line, in path order, and a test file none', () => {
  const mixed = {
    edited: ['src/Total.cs', 'src/total.mjs', 'docs/notes.md', 'tests/unit/total.test.mjs'],
    tracked: {
      'src/Total.cs': 'public static class Total {}\n',
      'docs/notes.md': '# Notes\n',
    },
  };
  assertModules(mixed, [
    'Not checked: docs/notes.md - no reader for .md',
    'Not checked: src/Total.cs - no reader for .cs',
    PARSE_ROW,
    ROUND_HALF,
  ]);
  const bare = { edited: ['bin/run'], tracked: { 'bin/run': '#!/bin/sh\necho ok\n' } };
  assertModules(bare, ['Not checked: bin/run - no reader for a file with no extension']);
  assertModules({ edited: ['src/gone.mjs'] }, ['Not checked: src/gone.mjs - cannot be read']);
});

test('[R214-04] every export form is named in file order, and text in comments or literals counts for nothing', () => {
  const module = [
    '// export const inLineComment = 1;',
    '/* export function inBlockComment() {} */',
    "const text = 'export const inString = 1;';",
    'const page = `export const inTemplate = ${text};`;',
    'const pattern = /export const inRegex = [\'"`]/;',
    '',
    'export default function sum(items) {',
    '  return items.length + page.length + Number(pattern.test(text));',
    '}',
    '',
    'export class Ledger {}',
    '',
    'export const { low, high } = { low: 1, high: 2 };',
    '',
    'const inner = 3;',
    'export { inner as outer };',
    '',
    "export { rate } from './rate.mjs';",
    '',
  ].join('\n');
  const imports = "import sum, { Ledger, low, high, outer, rate } from '../src/total.mjs';";
  const calc = [
    `// ${imports}`,
    `/* ${imports} */`,
    `const text = "${imports}";`,
    `const page = \`${imports}\`;`,
    "const pattern = /import \\* as sums from '..\\/src\\/total.mjs'/;",
    'console.log(text, page, pattern);',
    '',
  ].join('\n');
  const options = {
    tracked: {
      'src/total.mjs': module,
      'src/rate.mjs': 'export const rate = 2;\n',
      'bin/calc.mjs': calc,
      'tests/unit/total.test.mjs': "import { test } from 'node:test';\n\ntest('nothing', () => {});\n",
    },
  };
  const names = ['default', 'Ledger', 'low', 'high', 'outer', 'rate'];
  assertModules(
    options,
    names.map((name) => `Public but unused: src/total.mjs: ${name}`),
  );
});

test('[R214-05] an import in another letter case counts only with core.ignorecase', () => {
  const calc = `${CALC}\nimport { parseRow } from '../src/Total.mjs';\n\nconsole.log(parseRow('1'));\n`;
  const tracked = { 'bin/calc.mjs': calc };
  assertModules({ tracked, ignoreCase: true }, [ROUND_HALF]);
  assertModules({ tracked, ignoreCase: false }, [PARSE_ROW, ROUND_HALF]);
});

test('[R214-06] a missing phase file exits 3, wrong arguments exit 2, and no planned Card prints nothing', () => {
  withBase({}, (repo) => {
    const missing = run(repo, 'modules', 'calc', 'P09');
    assert.deepEqual(
      outLines(missing),
      ['public-functions: no phase file .workflow/plans/calc/phase-09.md'],
      missing.stderr,
    );
    assert.equal(missing.status, 3, missing.stderr);
    const wrong = [['frobnicate', 'calc', 'P04'], ['modules', 'calc'], ['modules'], []];
    for (const args of wrong) {
      const res = run(repo, ...args);
      assert.ok(res.stderr.includes(USAGE), `${args.join(' ')}: ${res.stderr}`);
      assert.equal(res.status, 2, `${args.join(' ')}: ${res.stderr}`);
    }
  });
  withBase({ status: 'completed' }, (repo) => {
    const res = run(repo, 'modules', 'calc', 'P04');
    assert.equal(res.stdout, '', res.stderr);
    assert.equal(res.status, 0, res.stderr);
  });
});
