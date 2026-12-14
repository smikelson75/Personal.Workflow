import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_URL = new URL('../../.github/skills/pull-work/scripts/landing-audit.mjs', import.meta.url).href;
const SCRIPT_PATH = fileURLToPath(SCRIPT_URL);

let runs = 0;

// Runs the command line in-process from `cwd`; a cache-busting query makes every import execute the direct-run guard.
// Every global is restored before the caller asserts.
async function runCli(cwd, { args = [], argv1 = SCRIPT_PATH, path } = {}) {
  const saved = {
    out: process.stdout.write,
    err: process.stderr.write,
    argv: process.argv,
    exitCode: process.exitCode,
    cwd: process.cwd(),
    path: process.env.PATH,
  };
  const out = [];
  const err = [];
  let exitCode;
  try {
    process.stdout.write = (chunk) => (out.push(String(chunk)), true);
    process.stderr.write = (chunk) => (err.push(String(chunk)), true);
    process.argv = argv1 === null ? [process.execPath] : [process.execPath, argv1, ...args];
    process.exitCode = undefined;
    if (path !== undefined) process.env.PATH = path;
    process.chdir(cwd);
    await import(`${SCRIPT_URL}?run=${++runs}`);
    exitCode = process.exitCode;
  } finally {
    process.stdout.write = saved.out;
    process.stderr.write = saved.err;
    process.argv = saved.argv;
    process.exitCode = saved.exitCode;
    process.env.PATH = saved.path;
    process.chdir(saved.cwd);
  }
  return { code: exitCode ?? 0, out: out.join(''), err: err.join('') };
}

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const git = (dir, args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' });

function commit(dir, message, files = {}) {
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '--allow-empty', '--cleanup=verbatim', '-m', message]);
}

// A repo with one commit on main, checked out on a new Working Branch.
function repo(mainMessage = 'chore: start') {
  const dir = mkdtempSync(join(tmpdir(), 'la-cli-'));
  dirs.push(dir);
  git(dir, ['init', '-q', '-b', 'main']);
  for (const [key, value] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.invalid'],
    ['commit.gpgsign', 'false'],
    ['core.autocrlf', 'false'],
    ['core.hooksPath', '.no-hooks'],
  ]) {
    git(dir, ['config', key, value]);
  }
  commit(dir, mainMessage, { 'README.md': 'x\n' });
  git(dir, ['checkout', '-q', '-b', 'workflow/calc-p12']);
  return dir;
}

const plan = (rows, locked = '') =>
  `# Plan\n\n${locked}\n## Phases\n\n| ID | Name | Status |\n|---|---|---|\n${rows
    .map(([id, status]) => `| ${id} | x | ${status} |\n`)
    .join('')}`;
const planFile = (slug) => `.workflow/plans/${slug}/plan.md`;
const review = (id, n = 0) => `Audit-Review: ${id} sweep contract=${n} trust=0 sibling=0 fix=0 dropped=0`;

// Products the branch changes that have nothing to audit: a spec without a plan, and a plan with no completed Phase.
const unaudited = {
  '.workflow/specs/solo-spec.md': '# Solo\n',
  [planFile('idle')]: plan([['P01', 'in progress']]),
};

const PHASE_12 = `# P12 - Parsing

Intro.

## S01 - Totals
- **Retry 1:** first body line
Prose that mentions ## S08 - Review round 1 fix: inline
- **Retry 2:** after inline hashes

## Notes ## S09 - Review round 1 fix: ghost

- **Retry 3:** under a heading that is not a Card

## S10 - Review round 1 fix: parser

- **Files:** edit \`a\`

## S11 - Review round 1 fix: beta

## S13 - Review round 1 fix: gamma

## S14 - Repair fixtures for S10

- **Verdict:** approve
`;

test('importing the library does not run the command line', async () => {
  await import(SCRIPT_URL);
  assert.equal(process.exitCode, undefined);
});

test('the audit is built from the phase files and the branch commit trailers', async () => {
  const dir = repo(`docs(calc): before the branch\n\n${review('P12', 900)}\n`);
  commit(dir, 'docs(calc): plan', {
    ...unaudited,
    [planFile('calc')]: plan(
      [
        ['P02', 'completed'],
        ['P12', 'completed'],
      ],
      '- Tests locked: `abc1234def`\n',
    ),
    '.workflow/plans/calc/phase-02.md': '## S01 - Setup\n\n- **Retry 1:** single-digit phase\n',
    '.workflow/plans/calc/phase-12.md': PHASE_12,
  });
  commit(
    dir,
    [
      'docs(calc): review',
      '',
      'Audit-Review: P12 sweep contract=11 trust=12 sibling=13 fix=14 dropped=15',
      'Audit-Dropped: P12 src/a.mjs:42 - first reason',
      'Audit-Sibling: P12 S10',
      '> Audit-Review: P12 merge contract=1 trust=0 sibling=0 fix=0 dropped=0',
      'Audit-Review: P12 refix contract=1 trust=0 sibling=0 fix=0 dropped=0 and more',
      '> Audit-Dropped: P12 src/quoted.mjs:1 - quoted',
      '> Audit-Sibling: P12 S11',
      'Audit-Sibling: P12 S13 and more',
      '',
    ].join('\n'),
  );
  commit(dir, 'feat(calc)!: more\n\nAudit-Dropped: P12 src/b.mjs:7 - second reason\n');
  commit(dir, `Revert "docs(calc): review"\n\n${review('P12', 100)}\n`);
  commit(dir, `tidy up\n\n${review('P12', 200)}\n`);
  commit(dir, `docs(calc): other phase\n\n${review('P09', 300)}\n`);

  assert.deepEqual(await runCli(dir), {
    code: 0,
    err: '',
    out: [
      'Landing Audit:',
      'Review: P12: 36 findings (11 contract, 12 trust, 13 sibling) -> 14 fix Cards, 15 dropped, 0 re-review rounds',
      '- dropped src/a.mjs:42 - first reason',
      '- dropped src/b.mjs:7 - second reason',
      'Review: P02: not recorded',
      'Fixes: 3 fix Cards (S10, S11, S13), 1 sibling sweeps, 3 senior retries',
      '- S10: parser (1 files)',
      '- S11: beta (0 files)',
      '- S13: gamma (0 files)',
      '- S01: senior retry 1 - single-digit phase',
      '- S01: senior retry 1 - first body line',
      '- S01: senior retry 2 - after inline hashes',
      'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
      '- S14: fixture repair - approve',
      '',
    ].join('\n'),
  });
});

test('a Card heading or dropped trailer broken by a stray line ending is ignored', async () => {
  const dir = repo();
  commit(dir, 'docs(calc): plan', {
    [planFile('calc')]: plan([['P01', 'completed']], '- Tests locked: `abc1234def`\n'),
    '.workflow/plans/calc/phase-01.md': '## S01 - Review round 1 fix: a\r\r\n\n## S02 - Review round 1 fix: b c\n',
  });
  commit(
    dir,
    'docs(calc): review\n\n' +
      'Audit-Review: P01 sweep contract=1 trust=0 sibling=0 fix=0 dropped=1\n' +
      'Audit-Dropped: P01 a.mjs:1 - a b\n',
  );
  const r = await runCli(dir);
  assert.deepEqual([r.code, r.err], [0, '']);
  assert.deepEqual(r.out.split('\n'), [
    'Landing Audit:',
    'Review: P01: 1 findings (1 contract, 0 trust, 0 sibling) -> 0 fix Cards, 1 dropped, 0 re-review rounds',
    'Fixes: none',
    'Oracle: unchanged since abc1234',
    '',
  ]);
});

test('an unscoped commit records nothing, even for a Product named undefined', async () => {
  const dir = repo();
  commit(dir, 'docs(undefined): plan', { [planFile('undefined')]: plan([['P01', 'completed']]) });
  commit(dir, `tidy up\n\n${review('P01')}\n`);
  const r = await runCli(dir);
  assert.deepEqual([r.code, r.err], [0, '']);
  assert.deepEqual(r.out.split('\n'), [
    'Landing Audit:',
    'Review: P01: not recorded',
    'Fixes: none',
    'Oracle: unchanged since main',
    '',
  ]);
});

test('several audited Products are named, each with its own Tests locked ref', async () => {
  const dir = repo();
  const done = [['P01', 'completed']];
  commit(dir, 'docs(calc): plan', {
    ...unaudited,
    [planFile('alpha')]: plan(done, '- Tests locked: `aaaaaaa111`\n'),
    [planFile('beta')]: plan(done, 'Note - Tests locked: prose\n- Tests locked:   `bbbbbbb222`\n'),
    [planFile('gamma')]: plan(done, '- Tests locked:`ccccccc333`\n'),
    [planFile('omega')]: plan(done),
  });
  const r = await runCli(dir);
  assert.deepEqual([r.code, r.err], [0, '']);
  assert.deepEqual(r.out.split('\n'), [
    'Landing Audit:',
    'Review: alpha P01: not recorded',
    'Review: beta P01: not recorded',
    'Review: gamma P01: not recorded',
    'Review: omega P01: not recorded',
    'Fixes: none',
    'Oracle: unchanged since alpha aaaaaaa, beta bbbbbbb, gamma ccccccc, omega main',
    '',
  ]);
});

test('a Tests locked value is read only from a whole list line of plan.md', async () => {
  const dir = repo();
  const done = [['P01', 'completed']];
  const small = '- Tests locked: none (small lane)';
  commit(dir, 'docs(calc): plan', {
    [planFile('alpha')]: plan(done, 'Note - Tests locked: `aaaaaaa111`\n'),
    [planFile('beta')]: plan(done, `Note ${small}\n`),
    [planFile('delta')]: plan(done, `${small} until P02\n`),
    // The next line follows at once, with no blank line between.
    [planFile('gamma')]: plan(done, small),
    [planFile('omega')]: plan(done, `${small}  \n`),
  });
  const r = await runCli(dir);
  assert.deepEqual([r.code, r.err], [0, '']);
  assert.equal(
    r.out.split('\n').at(-2),
    'Oracle: unchanged since alpha main, beta main, delta main, ' +
      'gamma no lock (small lane), omega no lock (small lane)',
  );
});

test('with no audited Product nothing is printed and no commit history is read', async () => {
  const dir = repo();
  commit(dir, 'docs(idle): plan', unaudited);
  // An unreadable history setting makes any `git log` fail.
  git(dir, ['config', 'log.date', 'bogus']);
  assert.deepEqual(await runCli(dir), { code: 0, out: '', err: '' });
});

test('a failing git log is reported on stderr with exit 1', async () => {
  const dir = repo();
  commit(dir, 'docs(calc): plan', { [planFile('calc')]: plan([['P01', 'completed']]) });
  git(dir, ['config', 'log.date', 'bogus']);
  const r = await runCli(dir);
  assert.deepEqual([r.code, r.out], [1, '']);
  assert.match(r.err, /^landing-audit: git log failed: [^\n]*bogus\n$/);
});

test('a git that cannot be started is reported with its own error', async () => {
  const dir = repo();
  const r = await runCli(dir, { path: '' });
  assert.deepEqual([r.code, r.out], [1, '']);
  assert.match(r.err, /^landing-audit: .*ENOENT/);
});

test('any argument is a usage error', async () => {
  assert.deepEqual(await runCli(repo(), { args: ['extra'] }), {
    code: 2,
    out: '',
    err: 'usage: node landing-audit.mjs\n',
  });
});

test('HEAD on main stops with exit 3', async () => {
  const dir = repo();
  git(dir, ['checkout', '-q', 'main']);
  assert.deepEqual(await runCli(dir), { code: 3, out: 'Landing Audit: HEAD is on main.\n', err: '' });
});

test('the command line runs only when the script itself is started', async () => {
  const dir = repo();
  git(dir, ['checkout', '-q', 'main']);
  const silent = { code: 0, out: '', err: '' };
  assert.deepEqual(await runCli(dir, { argv1: join(dir, 'other.mjs') }), silent);
  assert.deepEqual(await runCli(dir, { argv1: null }), silent);
});
