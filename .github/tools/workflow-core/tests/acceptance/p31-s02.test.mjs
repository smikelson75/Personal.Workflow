import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot, tempRepo } from '../../support/harness.mjs';

const CORE = '.github/skills/pull-work/scripts/landing-audit-core.mjs';
const UNIT = 'tests/unit/landing-audit.test.mjs';
const CLI = 'tests/cli/landing-audit-cli.test.mjs';
const CLI_OLD = ['tests/unit/landing-audit-cli.test.mjs', 'tests/integration/landing-audit-cli.test.mjs'];

const MOVED = 'importing the library does not run the command line';

// Titles of the two suites before the split (captured from the files as they stood).
const UNIT_TITLES = [
  'no audited Product gives no lines',
  'the Oracle ref is main without a Tests locked value',
  'the Oracle ref lists every Product in multi form',
  'a single small-lane Product names no lock ref',
  'a small-lane Product in a mixed multi list reads "no lock" beside a locked one',
  'several small-lane Products each read "no lock"',
  'a small-lane Product with an Oracle edit Card keeps the edit form',
  'a clean re-review round is counted, not reported as clean',
  'dropped findings keep commit order across Products and carry the slug',
  'a sibling sweep counts once per fix Card and only for fix Cards',
  'an Oracle edit Card takes its last verdict, or none',
  'findings sum over every recorded Phase and only unrecorded Phases are listed as such',
  'clean sweeps of several Phases share one clean line',
  'only Review fix Cards and Retry lines at the start of a line are counted as fixes',
  'retries without a fix Card are reported without a Card list',
  'a Files or Retry line broken by a line separator is not read',
  'a Review fix title broken by a line break is not a fix Card',
  'only an exact Verdict line counts, and approvals are counted',
];
const CLI_TITLES = [
  'the audit is built from the phase files and the branch commit trailers',
  'a Card heading or dropped trailer broken by a stray line ending is ignored',
  'an unscoped commit records nothing, even for a Product named undefined',
  'several audited Products are named, each with its own Tests locked ref',
  'a Tests locked value is read only from a whole list line of plan.md',
  'with no audited Product nothing is printed and no commit history is read',
  'a failing git log is reported on stderr with exit 1',
  'a git that cannot be started is reported with its own error',
  'any argument is a usage error',
  'HEAD on main stops with exit 3',
  'the command line runs only when the script itself is started',
];

const SHELL_NAMES = ['landing-audit.mjs', 'oracle-edit.mjs', 'review-scope.mjs'];
const LISTED = ['child_process', 'fs', 'fs/promises', 'net', 'http', 'https'];

// ---- the R168 checker over a root folder, for landing-audit ----

const readIn = (root, rel) => {
  const abs = join(root, rel);
  return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
};

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const titlesOf = (text) => [...text.matchAll(/^\s*test\(\s*(['"])(.*?)\1\s*,/gm)].map((m) => m[2]);

// Every module specifier named by a static import, export-from, or dynamic import().
const specifiers = (code) => [
  ...[...code.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])(.*?)\1/g)].map((m) => m[2]),
  ...[...code.matchAll(/\bimport\s*(['"])(.*?)\1/g)].map((m) => m[2]),
  ...[...code.matchAll(/\bimport\s*\(\s*(['"`])(.*?)\1/g)].map((m) => m[2]),
];

function checkCore(root) {
  const text = readIn(root, CORE);
  if (text === null) return [`${CORE}: missing`];
  const code = stripComments(text);
  const out = [];
  for (const spec of specifiers(code)) {
    const bare = spec.replace(/^node:/, '');
    if (LISTED.includes(bare)) out.push(`${CORE}: imports ${spec}`);
    if (SHELL_NAMES.some((n) => spec.endsWith(n))) out.push(`${CORE}: imports a CLI shell ${spec}`);
  }
  if (/(^|[^.\w$])process\b/.test(code)) out.push(`${CORE}: uses the process global`);
  return out;
}

function checkLocation(root) {
  const out = [];
  for (const rel of CLI_OLD) {
    if (readIn(root, rel) !== null) out.push(`${rel}: CLI suite is not under tests/cli/`);
  }
  const text = readIn(root, CLI);
  if (text === null) {
    out.push(`${CLI}: missing`);
    return out;
  }
  const have = titlesOf(text);
  for (const title of [...CLI_TITLES, MOVED]) {
    if (!have.includes(title)) out.push(`${CLI}: title missing: ${title}`);
  }
  return out;
}

function namesShell(text) {
  const literals = text.match(/(['"`])(?:(?!\1)[^\\\n]|\\.)*\1/g) ?? [];
  return literals.some((lit) => /landing-audit\.mjs/.test(lit));
}

function checkUnit(root) {
  const text = readIn(root, UNIT);
  if (text === null) return [`${UNIT}: missing`];
  const code = stripComments(text);
  const out = [];
  if (!specifiers(code).some((s) => s.endsWith('landing-audit-core.mjs'))) {
    out.push(`${UNIT}: does not import landing-audit-core.mjs`);
  }
  if (namesShell(code)) out.push(`${UNIT}: names landing-audit.mjs`);
  if (specifiers(code).some((s) => s.replace(/^node:/, '') === 'child_process')) {
    out.push(`${UNIT}: imports node:child_process`);
  }
  const have = titlesOf(text);
  for (const title of UNIT_TITLES) {
    if (!have.includes(title)) out.push(`${UNIT}: title missing: ${title}`);
  }
  return out;
}

// ---- helpers ----

const withCopy = (rels, mutate, fn) => {
  const repo = tempRepo();
  try {
    for (const rel of rels) repo.write(rel, mutate(rel, read(rel)));
    fn(repo.dir);
  } finally {
    repo.cleanup();
  }
};

const same = (_rel, text) => text;

test('[R168-01] the landing-audit core imports no process, file, or network module, no process global, and no CLI shell', () => {
  assert.deepEqual(checkCore(repoRoot), []);

  withCopy([CORE], same, (dir) => assert.deepEqual(checkCore(dir), []));
  withCopy(
    [CORE],
    (_rel, text) => `import { execFileSync } from 'node:child_process';\n${text}`,
    (dir) => {
      const v = checkCore(dir);
      assert.ok(v.length > 0);
      assert.ok(v.every((s) => s.includes('landing-audit-core.mjs')));
      assert.ok(v.some((s) => s.includes('child_process')));
    },
  );
  withCopy(
    [CORE],
    (_rel, text) => `${text}\nexport const cwd = process.cwd();\n`,
    (dir) => assert.ok(checkCore(dir).some((s) => s.includes('landing-audit-core.mjs') && s.includes('process'))),
  );
  withCopy(
    [CORE],
    (_rel, text) => `import { main } from './landing-audit.mjs';\n${text}`,
    (dir) => assert.ok(checkCore(dir).some((s) => s.includes('landing-audit-core.mjs'))),
  );
});

test('[R168-02] the landing-audit CLI suite lives in tests/cli with its 11 earlier titles and the moved direct-run title', () => {
  assert.deepEqual(checkLocation(repoRoot), []);

  withCopy([CLI], same, (dir) => assert.deepEqual(checkLocation(dir), []));
  // The suite left under tests/unit/ instead of moving.
  {
    const repo = tempRepo();
    try {
      repo.write(CLI_OLD[0], read(CLI));
      const v = checkLocation(repo.dir);
      assert.ok(v.some((s) => s.includes(CLI_OLD[0])));
    } finally {
      repo.cleanup();
    }
  }
});

test('[R168-03] the landing-audit unit suite imports the core, names no shell, spawns nothing, and keeps its 18 other titles', () => {
  assert.deepEqual(checkUnit(repoRoot), []);

  withCopy([UNIT], same, (dir) => assert.deepEqual(checkUnit(dir), []));

  const faults = {
    'static import': "import { formatAudit as old } from '../../.github/skills/pull-work/scripts/landing-audit.mjs';\n",
    'export from': "export { formatAudit as old } from '../../.github/skills/pull-work/scripts/landing-audit.mjs';\n",
    'dynamic import': "const late = await import('../../.github/skills/pull-work/scripts/landing-audit.mjs');\n",
    'new URL': "const where = new URL('../../.github/skills/pull-work/scripts/landing-audit.mjs', import.meta.url);\n",
    'spawned command': "const cmd = 'node .github/skills/pull-work/scripts/landing-audit.mjs';\n",
  };
  for (const [form, line] of Object.entries(faults)) {
    withCopy(
      [UNIT],
      (_rel, text) => `${line}${text}`,
      (dir) => {
        const v = checkUnit(dir);
        assert.ok(
          v.some((s) => s.includes(UNIT) && s.includes('names landing-audit.mjs')),
          `${form}: ${v.join('; ')}`,
        );
      },
    );
  }
  // Naming the core is not naming the shell.
  withCopy(
    [UNIT],
    (_rel, text) => `const core = './landing-audit-core.mjs';\n${text}`,
    (dir) => assert.deepEqual(checkUnit(dir), []),
  );
  withCopy(
    [UNIT],
    (_rel, text) => `import { execFileSync } from 'node:child_process';\n${text}`,
    (dir) => assert.ok(checkUnit(dir).some((s) => s.includes(UNIT) && s.includes('child_process'))),
  );
});
