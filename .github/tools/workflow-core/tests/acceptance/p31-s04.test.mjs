import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const UNIT = 'tests/unit/review-scope.test.mjs';
const CLI = 'tests/cli/review-scope-cli.test.mjs';
const CORE = '.github/skills/pull-work/scripts/review-scope-core.mjs';
const SHELL = '.github/skills/pull-work/scripts/review-scope.mjs';
const OLD_CLI = 'tests/integration/review-scope-cli.test.mjs';

// Titles of tests/unit/review-scope.test.mjs before the split, minus the direct-run test (21).
const UNIT_TITLES = [
  'oraclePaths reads every backticked path on the Oracle line only',
  'excluded covers .workflow and whole Oracle path segments',
  'a build, fix, or setup Card writing a product path makes a code Phase',
  'other Card kinds do not make a code Phase',
  'a code Card with no writable product path does not make a code Phase',
  'one product path among excluded ones is enough',
  'Kind and Files are read per Card, with CRLF line ends',
  'a section that is not a Card is ignored',
  'oraclePaths reads an LF plan, and only a line that starts with the Oracle label',
  'excluded matches any of several Oracle roots, and roots with several trailing slashes',
  'the Kind line accepts backticks and any spacing, and needs the whole kind word',
  'any one Card may make the Phase a code Phase',
  'only a heading that begins a line and names a Card number starts a Card',
  'only the Files line counts, not other lines that say create or edit',
  'bare paths in a Files line are split on commas and read up to the first space',
  'a Files part is a create or edit verb at its start, followed by space and paths',
  'Files parts may follow each other with any spacing, or none',
  'a create or edit on a line that is not the Files line adds no path',
  'any whitespace, including a line separator, may stand between the verb and its paths',
  'a path followed by a note holding U+2028, U+2029, or a lone CR still counts',
  'an excluded path holding a line separator is not cut short into a product path',
];

const DIRECT_RUN_TITLE = 'importing the library does not run the command line';

// Titles of the CLI suite before the move (14).
const CLI_TITLES = [
  'sweep lists the Working Branch files against main, minus .workflow and Oracle paths, sorted',
  'sweep of a Phase with no code Card runs no lens and exits 4',
  'sweep stops with exit 3 when the plan or Phase file cannot be read',
  'refix lists the files of the Working Branch commits after the pre-fix commit, not merges or what main brought in',
  'a ref that does not name a commit stops with exit 3, and is never read as a git option',
  'merge lists what the merge brought in that still differs from main',
  'a merge that brought in nothing differing from main runs no lens and exits 4',
  'a git failure with a multi-line message stops on one line with exit 3',
  'a git failure with no message names the git command that failed',
  'on main or a detached HEAD it stops: not on a Working Branch',
  'wrong arguments print the usage on stderr and exit 2',
  'a Phase id may be longer than two digits and a slug may start with a digit and hold dashes',
  'an error that is not a scope stop goes to stderr with exit 1',
  'imported as a library, the command line does not run',
];

const LISTED = ['child_process', 'fs', 'fs/promises', 'net', 'http', 'https'];

const readIf = (root, rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);

function titlesOf(text) {
  const out = [];
  const re = /^\s*(?:test|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/gm;
  let m;
  while ((m = re.exec(text)) !== null) out.push(m[2].replace(/\\(.)/g, '$1'));
  return out;
}

function specifiers(text) {
  const out = [];
  for (const re of [/\bfrom\s*(['"])([^'"]+)\1/g, /\bimport\s*(['"])([^'"]+)\1/g, /\bimport\(\s*(['"`])([^'"`]+)\1/g, /\brequire\(\s*(['"`])([^'"`]+)\1/g]) {
    let m;
    while ((m = re.exec(text)) !== null) out.push(m[2]);
  }
  return out;
}

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// The R168 check for review-scope over a root folder; returns violation strings.
function checkR168(root) {
  const violations = [];
  for (const dir of ['tests/unit', 'tests/integration']) {
    if (existsSync(join(root, dir, 'review-scope-cli.test.mjs'))) {
      violations.push(`${dir}/review-scope-cli.test.mjs: the CLI suite must live in tests/cli/`);
    }
  }
  const cli = readIf(root, CLI);
  if (cli === null) violations.push(`${CLI}: missing`);
  else {
    const have = new Set(titlesOf(cli));
    for (const t of [...CLI_TITLES, DIRECT_RUN_TITLE]) if (!have.has(t)) violations.push(`${CLI}: missing title "${t}"`);
  }
  const unit = readIf(root, UNIT);
  if (unit === null) violations.push(`${UNIT}: missing`);
  else {
    const specs = specifiers(unit);
    if (!specs.some((s) => /(^|\/)review-scope-core\.mjs$/.test(s))) violations.push(`${UNIT}: does not import review-scope-core.mjs`);
    for (const s of specs) {
      if (!['node:test', 'node:assert/strict', 'node:assert'].includes(s) && !/(^|\/)review-scope-core\.mjs$/.test(s)) {
        violations.push(`${UNIT}: imports ${s}, not only the core`);
      }
    }
    if (/review-scope\.mjs/.test(unit)) violations.push(`${UNIT}: names the shell review-scope.mjs`);
    if (/child_process/.test(unit)) violations.push(`${UNIT}: uses node:child_process`);
    const have = new Set(titlesOf(unit));
    for (const t of UNIT_TITLES) if (!have.has(t)) violations.push(`${UNIT}: missing title "${t}"`);
    if (have.has(DIRECT_RUN_TITLE)) violations.push(`${UNIT}: still holds "${DIRECT_RUN_TITLE}"`);
  }
  const core = readIf(root, CORE);
  if (core === null) violations.push(`${CORE}: missing`);
  else {
    for (const s of specifiers(core)) {
      const bare = s.replace(/^node:/, '');
      if (LISTED.includes(bare)) violations.push(`${CORE}: imports ${s}`);
      if (/(^|\/)review-scope\.mjs$/.test(s)) violations.push(`${CORE}: imports the shell ${s}`);
    }
    if (/\bprocess\b/.test(stripComments(core))) violations.push(`${CORE}: uses the process global`);
  }
  return violations;
}

test('[R168-07] the review-scope CLI suite lives in tests/cli with all 15 titles; a copy with it under tests/unit fails', () => {
  assert.deepEqual(checkR168(repoRoot).filter((v) => v.includes('review-scope-cli.test.mjs')), []);

  const copy = mkdtempSync(join(tmpdir(), 'p31s04-'));
  try {
    const source = readIf(repoRoot, CLI) ?? readIf(repoRoot, OLD_CLI) ?? '';
    const put = (rel, text) => {
      mkdirSync(dirname(join(copy, rel)), { recursive: true });
      writeFileSync(join(copy, rel), text);
    };
    put('tests/unit/review-scope-cli.test.mjs', source);
    put(UNIT, readFileSync(join(repoRoot, UNIT), 'utf8'));
    put(CORE, readFileSync(join(repoRoot, CORE), 'utf8'));
    const found = checkR168(copy);
    assert.ok(
      found.some((v) => v.includes('tests/unit/review-scope-cli.test.mjs')),
      `expected a violation naming tests/unit/review-scope-cli.test.mjs, got ${JSON.stringify(found)}`,
    );
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('[R168-08] the review-scope unit suite imports only the core and holds its 21 titles; the core is pure', () => {
  const unit = readFileSync(join(repoRoot, UNIT), 'utf8');
  const specs = specifiers(unit);
  assert.ok(specs.some((s) => /(^|\/)review-scope-core\.mjs$/.test(s)));
  assert.equal(/review-scope\.mjs/.test(unit), false);
  assert.equal(/child_process/.test(unit), false);
  assert.deepEqual(checkR168(repoRoot).filter((v) => !v.startsWith(`${CLI}`) && !v.includes('review-scope-cli.test.mjs')), []);
  const have = new Set(titlesOf(unit));
  assert.deepEqual(UNIT_TITLES.filter((t) => !have.has(t)), []);
  assert.equal(have.has(DIRECT_RUN_TITLE), false);
});

const git = (repo, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

test('[R168-09] sweep calc P04 prints 3 file lines and the scope line and exits 0', () => {
  const repo = tempRepo();
  try {
    repo.write(
      '.workflow/plans/calc/plan.md',
      ['# calc plan', '', '- Spec: [calc-spec.md](../../specs/calc-spec.md)', '- Lane: standard', '- Oracle: `tests/acceptance`', '', '## P04 slices', '', '| # | Slice | Status |', '|---|-------|--------|', '| S01 | total | completed |', ''].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/phase-04.md',
      ['# P04 - phase', '', '- **Outcome:** calc works', '', '## S01 - card', '', '- **Kind:** build', '- **Goal:** do the thing', '- **Files:** edit `src/a.mjs`; edit `src/b.mjs`; create `src/c.mjs`', ''].join('\n'),
    );
    repo.write('src/a.mjs', 'export const a = 1;\n');
    repo.write('src/b.mjs', 'export const b = 1;\n');
    repo.commit('base');
    git(repo, 'switch', '-c', 'workflow/calc-p04');
    repo.write('src/a.mjs', 'export const a = 2;\n');
    repo.write('src/b.mjs', 'export const b = 2;\n');
    repo.write('src/c.mjs', 'export const c = 2;\n');
    repo.commit('feat(calc): files');

    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [join(repoRoot, SHELL), 'sweep', 'calc', 'P04'], { cwd: repo.dir, encoding: 'utf8', env });
    assert.equal(res.status, 0);
    assert.equal(res.stderr, '');
    assert.deepEqual(res.stdout.split(/\r?\n/).filter((l) => l.trim() !== ''), [
      'file: src/a.mjs',
      'file: src/b.mjs',
      'file: src/c.mjs',
      'Review scope: main...HEAD (3 files)',
    ]);
  } finally {
    repo.cleanup();
  }
});
