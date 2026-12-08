import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const LAND = '.github/skills/pull-work/scripts/land.mjs';

const specText = (slug, version) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = ({ slug, next, reconciled, testsLocked = 'none (small lane)', phases }) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: ${next}
- Tests locked: \`${testsLocked}\`
- Oracle: \`tests\`
- Reconciled: \`${reconciled}\`

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
${phases.join('\n')}
`;

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  }
  return res.stdout.trim();
};

const gitRaw = (repo, ...args) =>
  spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });

function installHook(repo, name, body) {
  const hooksDir = join(repo.dir, '.git', 'test-hooks');
  mkdirSync(hooksDir, { recursive: true });
  const hookPath = join(hooksDir, name);
  const normalized = body.replace(/\r\n/g, '\n');
  writeFileSync(hookPath, normalized.endsWith('\n') ? normalized : `${normalized}\n`, 'utf8');
  try {
    chmodSync(hookPath, 0o755);
  } catch {
    // Best effort on platforms without POSIX mode bits.
  }
  git(repo, 'config', 'core.hooksPath', '.git/test-hooks');
}

function setup() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  const specCommit = repo.commit('docs(calc): spec');
  const lock7 = specCommit.slice(0, 7);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      next: 'plan P02',
      reconciled: specCommit,
      testsLocked: lock7,
      phases: ['| P01 | init | completed | R1 |'],
    }),
  );
  repo.commit('docs(calc): plan');

  git(repo, 'switch', '-c', 'workflow/calc-p02');
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      next: 'done',
      reconciled: specCommit,
      testsLocked: lock7,
      phases: ['| P01 | init | completed | R1 |', '| P02 | second | completed | R2 |'],
    }),
  );
  repo.commit('feat(calc): complete P02');

  return { repo, specCommit, lock7 };
}

test('[R135-11] pre-commit hook rejection on main restores main, keeps branch, and exits 5', () => {
  const { repo } = setup();
  try {
    installHook(
      repo,
      'pre-commit',
      `#!/bin/sh
if [ "$(git symbolic-ref --short HEAD)" = "main" ]; then
  echo "blocked by policy"
  exit 1
fi
exit 0`,
    );
    const pre = git(repo, 'rev-parse', 'main');
    const pre7 = git(repo, 'rev-parse', '--short=7', 'main');
    const branchHead = git(repo, 'rev-parse', 'workflow/calc-p02');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 5, res.stderr);
    const outLines = lineList(res.stdout);
    assert.equal(
      outLines[0],
      `Landing stopped (hook-rejected): main stays at ${pre7}; workflow/calc-p02 is kept.`,
    );
    assert.ok(
      outLines.some((l) => l.includes('blocked by policy')),
      `expected stdout to hold "blocked by policy", got:\n${res.stdout}`,
    );
    assert.equal(git(repo, 'rev-parse', 'main'), pre);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/calc-p02');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), branchHead);
    assert.equal(git(repo, 'status', '--porcelain'), '');
    const squashMsgRel = git(repo, 'rev-parse', '--git-path', 'SQUASH_MSG');
    assert.equal(
      existsSync(resolve(repo.dir, squashMsgRel)),
      false,
      `expected ${squashMsgRel} not to exist`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R135-12] --subject overrides the squash-merge commit subject when commit-msg rejects the default', () => {
  const { repo } = setup();
  try {
    installHook(
      repo,
      'commit-msg',
      `#!/bin/sh
msg=$(cat "$1")
case "$msg" in
  "feat(calc): land"*)
    echo "rejected default subject" >&2
    exit 1
    ;;
esac
exit 0`,
    );

    const res = repo.run(LAND, ['land', 'calc', '--subject', 'feat(calc): ship P02']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'main~1'), 'feat(calc): ship P02');
  } finally {
    repo.cleanup();
  }
});

test('[R135-13] commit-msg hook rejection on ref-sync leaves updated plan unstaged on main and exits 6', () => {
  const { repo } = setup();
  try {
    installHook(
      repo,
      'commit-msg',
      `#!/bin/sh
msg=$(cat "$1")
case "$msg" in
  *"sync plan refs"*)
    echo "ref-sync rejected" >&2
    exit 1
    ;;
esac
exit 0`,
    );
    const pre = git(repo, 'rev-parse', 'main');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 6, res.stderr);
    assert.equal(git(repo, 'rev-parse', 'main~1'), pre);
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'main'), 'feat(calc): land P02');
    const m7 = git(repo, 'rev-parse', '--short=7', 'main');
    assert.equal(git(repo, 'branch', '--list', 'workflow/calc-p02'), '');
    const outLines = lineList(res.stdout);
    assert.equal(
      outLines[0],
      `Ref sync stopped (hook-rejected): ${m7} is on main; these plan files are updated but not committed:`,
    );
    assert.equal(outLines[1], '- .workflow/plans/calc/plan.md');
    assert.equal(
      gitRaw(repo, 'status', '--porcelain').stdout.replace(/\r?\n$/, ''),
      ' M .workflow/plans/calc/plan.md',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R135-14] moved main stops land before touching main or deleting the branch and exits 3', () => {
  const { repo } = setup();
  try {
    git(repo, 'switch', 'main');
    repo.write('README.md', 'moved on main\n');
    const mainHead = repo.commit('docs: move main');
    git(repo, 'switch', 'workflow/calc-p02');
    const branchHead = git(repo, 'rev-parse', 'workflow/calc-p02');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Landing stopped (main-moved-during-landing): main moved ahead of workflow/calc-p02.',
      'Rerun /pull-work calc to re-sync main and re-offer Branch Landing.',
    ]);
    assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/calc-p02');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), branchHead);
    assert.equal(git(repo, 'rev-parse', 'workflow/calc-p02'), branchHead);
  } finally {
    repo.cleanup();
  }
});

test('[R135-15] dirty tree, mid-Phase sibling, and HEAD on main stop land with no repo changes', () => {
  {
    const { repo } = setup();
    try {
      const mainHead = git(repo, 'rev-parse', 'main');
      const branchHead = git(repo, 'rev-parse', 'workflow/calc-p02');
      repo.write('notes.txt', 'wip\n');

      const res = repo.run(LAND, ['land', 'calc']);
      assert.equal(res.status, 3, res.stderr);
      assert.deepEqual(lineList(res.stdout), [
        'Uncommitted changes stop Branch Landing on workflow/calc-p02:',
        '- ./: notes.txt',
        'Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work calc.',
      ]);
      assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
      assert.equal(git(repo, 'rev-parse', 'workflow/calc-p02'), branchHead);
    } finally {
      repo.cleanup();
    }
  }

  {
    const { repo } = setup();
    try {
      const mainHead = git(repo, 'rev-parse', 'main');
      repo.write('.workflow/specs/tax-spec.md', specText('tax', 'v1'));
      const taxSpecCommit = repo.commit('docs(tax): spec');
      repo.write(
        '.workflow/plans/tax/plan.md',
        planText({
          slug: 'tax',
          next: 'P11 S02',
          reconciled: taxSpecCommit,
          testsLocked: taxSpecCommit.slice(0, 7),
          phases: ['| P11 | tax work | in progress | R1 |'],
        }),
      );
      const branchHead = repo.commit('docs(tax): mid-phase plan');

      const res = repo.run(LAND, ['land', 'calc']);
      assert.equal(res.status, 3, res.stderr);
      assert.deepEqual(lineList(res.stdout), [
        'Landing held (sibling-mid-phase): workflow/calc-p02 stays open.',
        '- tax: Next: P11 S02',
      ]);
      assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
      assert.equal(git(repo, 'rev-parse', 'workflow/calc-p02'), branchHead);
    } finally {
      repo.cleanup();
    }
  }

  {
    const { repo } = setup();
    try {
      git(repo, 'switch', 'main');
      const mainHead = git(repo, 'rev-parse', 'main');
      const branchHead = git(repo, 'rev-parse', 'workflow/calc-p02');

      const res = repo.run(LAND, ['land', 'calc']);
      assert.equal(res.status, 4, res.stderr);
      assert.deepEqual(lineList(res.stdout), ['Nothing to land: HEAD is on main.']);
      assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
      assert.equal(git(repo, 'rev-parse', 'workflow/calc-p02'), branchHead);
    } finally {
      repo.cleanup();
    }
  }
});
