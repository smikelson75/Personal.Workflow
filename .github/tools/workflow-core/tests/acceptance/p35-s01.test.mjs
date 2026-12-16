import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const CARD_CHECK = '.github/skills/pull-work/scripts/card-check.mjs';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const A_TEXT = 'export function add(a, b) {\n  return a + b;\n}\n';

const outLines = (text) => {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
};

const card = (id, files) => [
  `## ${id} - Slice ${id}`,
  '',
  '- **Kind:** build',
  `- **Goal:** Change ${files}`,
  '- **Depends on:** none',
  '- **Tier:** junior',
  '- **Review:** none',
  `- **Files:** edit \`${files}\``,
  '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
  '',
];

const phaseText = (cards) =>
  [
    '# P01 - Core',
    '',
    '- **Outcome:** Demo works',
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
    '  - lock: `git diff --exit-code HEAD -- tests/acceptance`',
    '  - mutation: fake-mut (fake-stack)',
    '',
    ...cards.flatMap(([id, files]) => card(id, files)),
  ].join('\n');

const planText = (baseSha, ids) =>
  [
    '# Demo plan',
    '',
    '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
    '- Lane: standard',
    '- Next: gate P01',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P01 slices',
    '',
    '| Card | Title | Status |',
    '| --- | --- | --- |',
    ...ids.map((id) => `| ${id} | Slice ${id} | in progress |`),
    '',
  ].join('\n');

// A clean repo whose HEAD holds src/a.mjs, the plan, and the running Cards (S01 edits src/a.mjs).
function setup(cards = [['S01', 'src/a.mjs']], extra = () => {}) {
  const repo = tempRepo();
  repo.write('src/a.mjs', A_TEXT);
  repo.write('tests/acceptance/demo.test.mjs', '// locked\n');
  extra(repo);
  const baseSha = repo.commit('base');
  repo.write(PLAN_FILE, planText(baseSha, cards.map(([id]) => id)));
  repo.write(PHASE_FILE, phaseText(cards));
  repo.commit('phase setup');
  return repo;
}

const git = (dir, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git ${args.join(' ')}: ${res.stderr}`);
  return res.stdout;
};

// A nested repository at `rel` holding a.txt, with one commit or none; returns its commit id (or null).
function nest(repo, rel, committed = true) {
  const dir = join(repo.dir, rel);
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-b', 'main');
  if (!committed) return null;
  repo.write(`${rel}/a.txt`, 'nested\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', 'nested commit');
  return git(dir, 'rev-parse', 'HEAD').trim();
}

const status = (repo) => outLines(git(repo.dir, 'status', '--porcelain', '--untracked-files=all'));

function assertKept(repo, rel, commit) {
  const dir = join(repo.dir, rel);
  assert.ok(existsSync(join(dir, '.git')), `${rel}/.git must still exist`);
  assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'nested\n');
  assert.equal(git(dir, 'rev-parse', 'HEAD').trim(), commit);
  assert.deepEqual(outLines(git(dir, 'log', '--format=%H')), [commit]);
}

const revert = (repo) => {
  const res = repo.run(CARD_CHECK, ['demo', 'S01', '--revert']);
  return { ...res, lines: outLines(res.stdout) };
};

test('[R99-20] --revert reverts every other changed path, leaves the nested repository, and exits 1', () => {
  const repo = setup();
  try {
    repo.write('src/a.mjs', 'export function add(a, b) {\n  return b + a;\n}\n');
    repo.write('a-new.txt', 'new\n');
    repo.write('zz.txt', 'new\n');
    const commit = nest(repo, 'nested/fix');

    const res = revert(repo);
    assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.deepEqual(res.lines, [
      'reverted: a-new.txt',
      'reverted: src/a.mjs',
      'reverted: zz.txt',
      'Left in place: nested/fix/',
    ]);
    assert.equal(readFileSync(join(repo.dir, 'src/a.mjs'), 'utf8'), A_TEXT);
    assert.equal(existsSync(join(repo.dir, 'a-new.txt')), false);
    assert.equal(existsSync(join(repo.dir, 'zz.txt')), false);
    assertKept(repo, 'nested/fix', commit);
    assert.deepEqual(status(repo), ['?? nested/fix/']);
  } finally {
    repo.cleanup();
  }
});

for (const where of ['src/a.mjs', 'src/a.mjs/deep']) {
  test(`[R99-21] --revert keeps a nested repository at ${where}/ where HEAD has the file src/a.mjs and does not restore it`, () => {
    const repo = setup();
    try {
      rmSync(join(repo.dir, 'src/a.mjs'));
      const commit = nest(repo, where);

      const res = revert(repo);
      assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
      assert.deepEqual(res.lines, [`Left in place: ${where}/`]);
      assert.ok(statSync(join(repo.dir, 'src/a.mjs')).isDirectory(), 'src/a.mjs is still the nested folder');
      assertKept(repo, where, commit);
    } finally {
      repo.cleanup();
    }
  });
}

test('[R99-22] --revert sets a staged nested repository back to untracked and keeps it', () => {
  const repo = setup();
  try {
    const commit = nest(repo, 'nested/fix');
    git(repo.dir, 'add', 'nested/fix');
    assert.ok(status(repo).some((line) => line.startsWith('A ')), 'fixture: the nested repository is staged');

    const res = revert(repo);
    assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.deepEqual(res.lines, ['Left in place: nested/fix/']);
    assert.deepEqual(outLines(git(repo.dir, 'status', '--porcelain')), ['?? nested/']);
    assertKept(repo, 'nested/fix', commit);
  } finally {
    repo.cleanup();
  }
});

test('[R99-23] --revert leaves a worktree folder and a commitless git init folder, named in ascending path order', () => {
  const repo = setup();
  try {
    git(repo.dir, 'worktree', 'add', '-b', 'wtbranch', 'wt');
    nest(repo, 'src/lib', false);
    const wtHead = git(join(repo.dir, 'wt'), 'rev-parse', 'HEAD').trim();

    const res = revert(repo);
    assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.deepEqual(res.lines, ['Left in place: src/lib/', 'Left in place: wt/']);
    assert.ok(existsSync(join(repo.dir, 'wt', '.git')), 'wt/.git must still exist');
    assert.equal(git(join(repo.dir, 'wt'), 'rev-parse', 'HEAD').trim(), wtHead);
    assert.ok(existsSync(join(repo.dir, 'src/lib', '.git')), 'src/lib/.git must still exist');
  } finally {
    repo.cleanup();
  }
});

test('[R99-24] --revert ignores a repository in another running Card, an ignored one, and a .git added to tracked src/', () => {
  const repo = setup(
    [
      ['S01', 'src/a.mjs'],
      ['S02', 'vendor/'],
    ],
    (r) => r.write('.gitignore', 'ignored/\n'),
  );
  try {
    repo.write('src/a.mjs', 'export function add(a, b) {\n  return b + a;\n}\n');
    nest(repo, 'vendor/lib');
    nest(repo, 'ignored');
    nest(repo, 'src', false);

    const res = revert(repo);
    assert.equal(res.status, 0, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.deepEqual(res.lines, ['reverted: src/a.mjs']);
    assert.equal(readFileSync(join(repo.dir, 'src/a.mjs'), 'utf8'), A_TEXT);
    for (const rel of ['vendor/lib', 'ignored', 'src']) {
      assert.ok(existsSync(join(repo.dir, rel, '.git')), `${rel}/.git must still exist`);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R99-25] --revert sets a submodule entry back to HEAD, keeps its new commit, and names it', () => {
  const repo = setup([['S01', 'src/a.mjs']], (r) => {
    nest(r, 'sub');
  });
  try {
    const subDir = join(repo.dir, 'sub');
    const headEntry = git(repo.dir, 'ls-tree', 'HEAD', 'sub').trim();
    assert.match(headEntry, /^160000 commit /, 'fixture: sub is a gitlink in HEAD');
    repo.write('sub/b.txt', 'second\n');
    git(subDir, 'add', '-A');
    git(subDir, 'commit', '-m', 'second');
    const newCommit = git(subDir, 'rev-parse', 'HEAD').trim();
    git(repo.dir, 'add', 'sub');
    assert.notEqual(git(repo.dir, 'ls-files', '-s', 'sub').split(/\s+/)[1], headEntry.split(/\s+/)[2]);

    const res = revert(repo);
    assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.deepEqual(res.lines, ['Left in place: sub/']);
    assert.equal(git(repo.dir, 'ls-files', '-s', 'sub').split(/\s+/)[1], headEntry.split(/\s+/)[2]);
    assert.equal(git(subDir, 'rev-parse', 'HEAD').trim(), newCommit);
    assert.ok(existsSync(join(subDir, '.git')));
    assert.equal(readFileSync(join(subDir, 'b.txt'), 'utf8'), 'second\n');
  } finally {
    repo.cleanup();
  }
});

// git init sets core.ignorecase=true only on a case-insensitive file system.
const ignoresCase = (dir) =>
  spawnSync('git', ['config', '--get', 'core.ignorecase'], { cwd: dir, encoding: 'utf8' }).stdout.trim() === 'true';

function keptOnceWhereCaseDiffers(t, where) {
  const repo = setup();
  try {
    if (!ignoresCase(repo.dir)) {
      t.skip('needs core.ignorecase=true');
      return;
    }
    rmSync(join(repo.dir, 'src/a.mjs'));
    const commit = nest(repo, where);

    const res = revert(repo);
    assertKept(repo, where, commit);
    assert.deepEqual(res.lines, [`Left in place: ${where}/`]);
    assert.equal(res.status, 1, `exit ${res.status}, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    assert.ok(statSync(join(repo.dir, 'src/a.mjs')).isDirectory(), 'src/a.mjs is not restored');
  } finally {
    repo.cleanup();
  }
}

test('[R99-29] --revert keeps a nested repository below src/A.mjs/ where HEAD has src/a.mjs and names it once', (t) => {
  keptOnceWhereCaseDiffers(t, 'src/A.mjs/deep');
});

test('[R99-30] --revert keeps a nested repository at src/A.mjs/ where HEAD has src/a.mjs and names it once', (t) => {
  keptOnceWhereCaseDiffers(t, 'src/A.mjs');
});
