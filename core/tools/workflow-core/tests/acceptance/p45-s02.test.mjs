import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/review-scope.mjs');
const TOTAL = 'src/total.mjs';
const PAD = '   ';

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

// Line n of a source file: `export const vNN = <value>;`, with `pad` as its trailing spaces.
const line = (n, value = n, pad = '') => `export const v${String(n).padStart(2, '0')} = ${value};${pad}`;

// 100 lines: lines 1 to 80 have trailing spaces, lines 81 to 100 have none.
const source = () =>
  `${Array.from({ length: 100 }, (_, i) => line(i + 1, i + 1, i < 80 ? PAD : '')).join('\n')}\n`;

const readRepo = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');

// Replace line n of a file with `text`.
function setLine(repo, rel, n, text) {
  const all = readRepo(repo, rel).split('\n');
  all[n - 1] = text;
  repo.write(rel, all.join('\n'));
}

// Repo on main with a Lint Config, a plan, a phase file, and source files; then the Working Branch is created.
function setup({ cards = [card('S02', 'build', 'edit `src/total.mjs`')], sources = [TOTAL] } = {}) {
  const repo = tempRepo();
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.workflow/plans/calc/plan.md', PLAN);
  repo.write('.workflow/plans/calc/phase-04.md', phaseText(cards));
  for (const rel of sources) repo.write(rel, source());
  repo.commit('base');
  git(repo, 'switch', '-c', 'workflow/calc-p04');
  return repo;
}

// A formatting commit: removes the trailing spaces of the files and nothing else.
function formatCommit(repo, paths, id = 'S02') {
  for (const rel of paths) repo.write(rel, readRepo(repo, rel).replace(/[ \t]+$/gm, ''));
  return repo.commit(`style(calc): format files for ${id}`);
}

// The behavior change: line 40 of the formatted file.
function behaviorCommit(repo) {
  setLine(repo, TOTAL, 40, line(40, 400));
  return repo.commit('feat(calc): Export the total');
}

// The base of the scenarios: the formatting commit, then the behavior change.
function baseBranch(repo, formatted = [TOTAL]) {
  formatCommit(repo, formatted);
  behaviorCommit(repo);
}

function commitOnMain(repo, n, text) {
  git(repo, 'switch', 'main');
  setLine(repo, TOTAL, n, text);
  repo.commit('feat: change on main');
  git(repo, 'switch', 'workflow/calc-p04');
}

// A merge of main that must be clean.
function mergeClean(repo) {
  git(repo, 'merge', '--no-ff', '--no-edit', 'main');
  return git(repo, 'rev-parse', 'HEAD');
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
const partLines = (res) => outLines(res).filter((l) => l.startsWith('Review part:'));
const all = (res) => `${res.stdout}\n${res.stderr}`;

// The range of the last line, which must be the scope line with 1 file.
function scopeRange(res) {
  const match = /^Review scope: (\S+) \(1 files\)$/.exec(outLines(res).at(-1) ?? '');
  assert.ok(match, all(res));
  return match[1];
}

// `git diff <range> -- <file>`: the whole text and the removed and added lines of its hunks.
function diffOf(repo, range, file) {
  const res = gitTry(repo, 'diff', '--no-color', '--no-ext-diff', range, '--', file);
  assert.equal(res.status, 0, res.stderr);
  const rows = res.stdout.split('\n');
  const first = rows.findIndex((row) => row.startsWith('@@'));
  const hunks = first === -1 ? [] : rows.slice(first);
  const pick = (sign) => hunks.filter((row) => row.startsWith(sign)).map((row) => row.slice(1));
  return { text: res.stdout, removed: pick('-'), added: pick('+') };
}

function assertDiff(repo, range, file, removed, added) {
  const diff = diffOf(repo, range, file);
  assert.deepEqual(diff.removed, removed, diff.text);
  assert.deepEqual(diff.added, added, diff.text);
}

test('[R194-12] sweep leaves out the formatting commit and a file that only it changed', () => {
  const repo = setup({
    cards: [card('S02', 'build', 'edit `src/total.mjs`; edit `src/old.mjs`')],
    sources: [TOTAL, 'src/old.mjs'],
  });
  try {
    baseBranch(repo, [TOTAL, 'src/old.mjs']);

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    const range = scopeRange(res);
    assertDiff(repo, range, TOTAL, [line(40)], [line(40, 400)]);
  } finally {
    repo.cleanup();
  }
});

test('[R194-13] sweep on a branch whose only change outside .workflow is a formatting commit exits 4', () => {
  const repo = setup();
  try {
    formatCommit(repo, [TOTAL]);
    repo.write('.workflow/plans/calc/plan.md', `${PLAN}- Next: gate P04\n`);
    repo.commit('docs(calc): update the plan');

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 4, all(res));
    assert.deepEqual(outLines(res), ['Review scope: no changed files'], all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R194-14] refix leaves out the formatting commit of the fix round', () => {
  const repo = setup({
    cards: [
      card('S02', 'build', 'edit `src/total.mjs`'),
      card('S03', 'fix', 'edit `src/tax.mjs`; edit `src/old.mjs`'),
    ],
    sources: [TOTAL, 'src/tax.mjs', 'src/old.mjs'],
  });
  try {
    baseBranch(repo);
    const preFix = git(repo, 'rev-parse', 'HEAD');
    formatCommit(repo, ['src/tax.mjs', 'src/old.mjs'], 'S03');
    setLine(repo, 'src/tax.mjs', 30, line(30, 300));
    repo.commit('fix(calc): Tax rounding');

    const res = run(repo, ['refix', 'calc', preFix]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/tax.mjs'], all(res));
    const range = scopeRange(res);
    assertDiff(repo, range, 'src/tax.mjs', [line(30)], [line(30, 300)]);
  } finally {
    repo.cleanup();
  }
});

test('[R194-15] sweep after a clean merge of main shows neither the main change nor a formatting change', () => {
  const repo = setup();
  try {
    baseBranch(repo);
    // Line 95 has no trailing spaces and is 15 lines from the nearest other changed line.
    commitOnMain(repo, 95, line(95, 950));
    mergeClean(repo);

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    const range = scopeRange(res);
    assertDiff(repo, range, TOTAL, [line(40)], [line(40, 400)]);
  } finally {
    repo.cleanup();
  }
});

test('[R194-16] sweep prints a Review part for a change made before the file was formatted', () => {
  const repo = setup();
  try {
    setLine(repo, TOTAL, 5, line(5, 500, PAD));
    repo.commit('feat(calc): Change line 5');
    formatCommit(repo, [TOTAL]);
    behaviorCommit(repo);

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.equal(partLines(res).length, 1, all(res));
    const part = /^Review part: (\S+) -- src\/total\.mjs$/.exec(outLines(res).at(-2) ?? '');
    assert.ok(part, all(res));
    const range = scopeRange(res);
    assertDiff(repo, part[1], TOTAL, [line(5, 5, PAD)], [line(5, 500, PAD)]);
    assertDiff(repo, range, TOTAL, [line(40)], [line(40, 400)]);
  } finally {
    repo.cleanup();
  }
});

test('[R194-26] sweep after a resolved conflict with main on a formatted line never shows the replaced text', () => {
  const repo = setup();
  try {
    baseBranch(repo);
    commitOnMain(repo, 10, line(10, 1000, PAD));
    const merge = gitTry(repo, 'merge', '--no-ff', '--no-edit', 'main');
    assert.notEqual(merge.status, 0, 'fixture: the merge of main must conflict');
    // Resolution: the branch file with main's line 10, without trailing spaces.
    git(repo, 'checkout', '--ours', '--', TOTAL);
    setLine(repo, TOTAL, 10, line(10, 1000));
    repo.commit('merge main');

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.deepEqual(partLines(res), [], all(res));
    const diff = diffOf(repo, scopeRange(res), TOTAL);
    assert.ok(diff.removed.includes(line(40)), diff.text);
    assert.ok(diff.added.includes(line(40, 400)), diff.text);
    const removed = diff.removed.filter((row) => row !== line(40));
    const added = diff.added.filter((row) => row !== line(40, 400));
    assert.ok(removed.length <= 1, diff.text);
    assert.ok(added.length <= 1, diff.text);
    for (const row of [...removed, ...added]) assert.equal(row.trimEnd(), line(10, 1000), diff.text);
    assert.ok(!diff.text.includes(line(10)), diff.text);
  } finally {
    repo.cleanup();
  }
});

test('[R194-17] merge leaves out the lines that only the formatting commit changed', () => {
  const repo = setup();
  try {
    baseBranch(repo);
    commitOnMain(repo, 95, line(95, 950));
    const merge = mergeClean(repo);

    const res = run(repo, ['merge', 'calc', merge]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    const range = scopeRange(res);
    assertDiff(repo, range, TOTAL, [line(40)], [line(40, 400)]);
  } finally {
    repo.cleanup();
  }
});

test('[R194-18] sweep on a branch with no formatting commit keeps main...HEAD and every change', () => {
  const repo = setup();
  try {
    setLine(repo, TOTAL, 40, line(40, 400, PAD));
    repo.commit('feat(calc): Export the total');
    setLine(repo, TOTAL, 20, line(20));
    repo.commit('style(calc): tidy the total');

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs'], all(res));
    assert.deepEqual(partLines(res), [], all(res));
    assert.equal(outLines(res).at(-1), 'Review scope: main...HEAD (1 files)', all(res));
    assertDiff(
      repo,
      'main...HEAD',
      TOTAL,
      [line(20, 20, PAD), line(40, 40, PAD)],
      [line(20), line(40, 400, PAD)],
    );
  } finally {
    repo.cleanup();
  }
});
