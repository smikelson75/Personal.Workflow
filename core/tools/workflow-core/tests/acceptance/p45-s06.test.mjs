import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/review-scope.mjs');
const TOTAL = 'src/total.mjs';

const gitTry = (repo, ...args) =>
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, encoding: 'utf8' });

const git = (repo, ...args) => {
  const res = gitTry(repo, ...args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const PLAN = [
  '# calc plan',
  '',
  '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
  '- Lane: standard',
  '- Oracle: `tests/acceptance`',
  '',
].join('\n');

const card = (id, kind, files) =>
  [`## ${id} - card`, '', `- **Kind:** ${kind}`, '- **Goal:** do the thing', `- **Files:** ${files}`, ''].join('\n');

const phaseText = (cards) => ['# P04 - phase', '', '- **Outcome:** calc works', '', ...cards].join('\n');

const text = (rows) => `${rows.join('\n')}\n`;

// Repo on main with a Lint Config, a plan, a phase file, and src/total.mjs; then the Working Branch is created.
function setup(rows, cards = [card('S02', 'build', 'edit `src/total.mjs`')]) {
  const repo = tempRepo();
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.workflow/plans/calc/plan.md', PLAN);
  repo.write('.workflow/plans/calc/phase-04.md', phaseText(cards));
  repo.write(TOTAL, text(rows));
  repo.commit('base');
  git(repo, 'switch', '-c', 'workflow/calc-p04');
  return repo;
}

function run(repo, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8', env });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

const outLines = (res) => res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
const fileLines = (res) => outLines(res).filter((l) => l.startsWith('file: '));
const all = (res) => `${res.stdout}\n${res.stderr}`;

// The added lines of `git diff <range> -- <file>`.
function addedLines(repo, range, file) {
  const res = gitTry(repo, 'diff', '--no-color', '--no-ext-diff', range, '--', file);
  assert.equal(res.status, 0, res.stderr);
  const rows = res.stdout.split('\n');
  const first = rows.findIndex((row) => row.startsWith('@@'));
  const hunks = first === -1 ? [] : rows.slice(first);
  return hunks.filter((row) => row.startsWith('+')).map((row) => row.slice(1));
}

// The added lines for `file` of the printed range and of every `Review part:` line for it.
function shownAdded(repo, res, file) {
  const scope = /^Review scope: (\S+) \(\d+ files\)$/.exec(outLines(res).at(-1) ?? '');
  assert.ok(scope, all(res));
  const ranges = [scope[1]];
  for (const row of outLines(res)) {
    const part = /^Review part: (\S+) -- (.+)$/.exec(row);
    if (part && part[2] === file) ranges.push(part[1]);
  }
  return ranges.flatMap((range) => addedLines(repo, range, file));
}

const BASE = ['import b;', 'import c;', 'import d;', 'import e;', 'run();'];
const ADDED = ['import b;', 'import c;', 'import d;', 'import e;', 'import a;', 'run();'];
const MOVED = ['import a;', 'import b;', 'import c;', 'import d;', 'import e;', 'run();'];

test('[R194-27] sweep keeps a file whose added line a formatting commit moved', () => {
  const repo = setup(BASE);
  try {
    repo.write(TOTAL, text(ADDED));
    repo.commit('feat(calc): Import a');
    repo.write(TOTAL, text(MOVED));
    repo.commit('style(calc): format files for S03');

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.ok(shownAdded(repo, res, TOTAL).includes('import a;'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R194-28] refix keeps an added line that a formatting commit of the fix round moved', () => {
  const repo = setup(BASE, [card('S02', 'build', 'edit `src/total.mjs`'), card('S07', 'fix', 'edit `src/total.mjs`')]);
  try {
    repo.write('.workflow/plans/calc/plan.md', `${PLAN}- Next: review P04\n`);
    const preFix = repo.commit('docs(calc): plan P04 review round 1');
    repo.write(TOTAL, text(ADDED));
    repo.commit('fix(calc): import a');
    repo.write(TOTAL, text(MOVED));
    repo.commit('style(calc): format files for S07');

    const res = run(repo, ['refix', 'calc', preFix]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.ok(shownAdded(repo, res, TOTAL).includes('import a;'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R194-29] merge keeps a file whose added line a formatting commit moved', () => {
  const base = ['import b;', 'import c;', 'import d;', 'import e;', '', 'run();'];
  const repo = setup(base);
  try {
    repo.write(TOTAL, text(['import b;', 'import c;', 'import d;', 'import e;', 'import a;', '', 'run();']));
    repo.commit('feat(calc): Import a');
    repo.write(TOTAL, text(['import a;', 'import b;', 'import c;', 'import d;', 'import e;', '', 'run();']));
    repo.commit('style(calc): format files for S03');
    git(repo, 'switch', 'main');
    repo.write(TOTAL, text(['import b;', 'import c;', 'import d;', 'import e;', '', 'run(1);']));
    repo.commit('feat: change on main');
    git(repo, 'switch', 'workflow/calc-p04');
    git(repo, 'merge', '--no-ff', '--no-edit', 'main');
    const merge = git(repo, 'rev-parse', 'HEAD');

    const res = run(repo, ['merge', 'calc', merge]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.ok(shownAdded(repo, res, TOTAL).includes('import a;'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R194-30] sweep keeps an added line that a formatting commit moved and reformatted', () => {
  const repo = setup(BASE);
  try {
    repo.write(TOTAL, text(['import b;', 'import c;', 'import d;', 'import e;', 'import   a;', 'run();']));
    repo.commit('feat(calc): Import a');
    repo.write(TOTAL, text(MOVED));
    repo.commit('style(calc): format files for S03');

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    const added = shownAdded(repo, res, TOTAL);
    assert.ok(added.includes('import   a;') || added.includes('import a;'), all(res));
  } finally {
    repo.cleanup();
  }
});
