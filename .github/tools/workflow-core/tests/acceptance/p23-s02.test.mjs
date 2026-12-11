import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/pull-work/scripts/review-scope.mjs');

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

const phaseText = (n, cards) => [`# P${n} - phase`, '', '- **Outcome:** calc works', '', ...cards].join('\n');

// Repo on main with plan, a phase file, and base source files; then the working branch is created.
function setup({ phase = '04', cards, branch, extra = {} }) {
  const repo = tempRepo();
  repo.write('.workflow/plans/calc/plan.md', PLAN);
  repo.write(`.workflow/plans/calc/phase-${phase}.md`, phaseText(phase, cards));
  repo.write('src/total.mjs', 'export const total = 1;\n');
  repo.write('src/tax.mjs', 'export const tax = 1;\n');
  repo.write('src/format.mjs', 'export const fmt = 1;\n');
  repo.write('src/a.mjs', 'export const a = 1;\n');
  repo.write('src/b.mjs', 'export const b = 1;\n');
  for (const [rel, text] of Object.entries(extra)) repo.write(rel, text);
  repo.commit('base');
  if (branch !== null) git(repo, 'switch', '-c', branch ?? `workflow/calc-p${phase}`);
  return repo;
}

const buildCard = (files) => [card('S01', 'build', files)];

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

// Merge main into the current branch, resolving the listed conflicting files with the given text.
function mergeMain(repo, resolutions = {}) {
  const res = gitTry(repo, 'merge', '--no-ff', '--no-edit', 'main');
  if (res.status !== 0) {
    for (const [rel, text] of Object.entries(resolutions)) repo.write(rel, text);
    repo.commit('merge main');
  }
  return git(repo, 'rev-parse', 'HEAD');
}

test('[R122-05] sweep on a code Phase prints the changed Files and a main...HEAD scope line', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    repo.commit('feat(calc): total');
    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/total.mjs']);
    assert.equal(outLines(res).at(-1), 'Review scope: main...HEAD (1 files)');
  } finally {
    repo.cleanup();
  }
});

test('[R122-06] sweep on a Phase whose Cards are all verify with no Files exits 4 not a code Phase', () => {
  const repo = setup({
    phase: '05',
    cards: [card('S01', 'verify', 'none'), card('S02', 'verify', 'none')],
  });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    repo.commit('chore: touch total');
    const res = run(repo, ['sweep', 'calc', 'P05']);
    assert.equal(res.status, 4, all(res));
    assert.ok(all(res).includes('Review scope: not a code Phase'), all(res));
    assert.equal(fileLines(res).length, 0);
  } finally {
    repo.cleanup();
  }
});

test('[R122-07] sweep on a Phase whose build Files are only Oracle and .workflow paths exits 4 not a code Phase', () => {
  const repo = setup({
    phase: '06',
    cards: buildCard('create `tests/acceptance/p06.test.mjs`; edit `.workflow/plans/calc/plan.md`'),
  });
  try {
    repo.write('tests/acceptance/p06.test.mjs', "import 'node:test';\n");
    repo.commit('test: p06');
    const res = run(repo, ['sweep', 'calc', 'P06']);
    assert.equal(res.status, 4, all(res));
    assert.ok(all(res).includes('Review scope: not a code Phase'), all(res));
    assert.equal(fileLines(res).length, 0);
  } finally {
    repo.cleanup();
  }
});

test('[R137-05] sweep includes a conflict resolved differently from main and excludes files merged unchanged from main', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`; edit `src/tax.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    repo.write('src/tax.mjs', 'export const tax = 2;\n');
    repo.commit('feat(calc): total and tax');
    git(repo, 'switch', 'main');
    repo.write('src/tax.mjs', 'export const tax = 3;\n');
    repo.commit('feat: tax on main');
    repo.write('src/format.mjs', 'export const fmt = 2;\n');
    repo.commit('feat: format on main');
    git(repo, 'switch', 'workflow/calc-p04');
    mergeMain(repo, { 'src/tax.mjs': 'export const tax = 4;\n' });

    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/tax.mjs', 'file: src/total.mjs']);
    assert.ok(!all(res).includes('src/format.mjs'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R137-06] sweep covers every Phase on the branch and excludes .workflow and Oracle paths', () => {
  const repo = setup({ phase: '12', cards: buildCard('edit `src/b.mjs`') });
  try {
    repo.write('src/a.mjs', 'export const a = 2;\n');
    repo.commit('feat(calc): P11 a');
    repo.write('src/b.mjs', 'export const b = 2;\n');
    repo.write('.workflow/plans/calc/plan.md', `${PLAN}- Next: gate P12\n`);
    repo.write('tests/acceptance/p12.test.mjs', "import 'node:test';\n");
    repo.commit('feat(calc): P12 b');

    const res = run(repo, ['sweep', 'calc', 'P12']);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/a.mjs', 'file: src/b.mjs']);
    assert.ok(!all(res).includes('.workflow/'), all(res));
    assert.ok(!all(res).includes('tests/acceptance/'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R137-07] refix prints only files changed after the pre-fix commit and echoes it in the scope line', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    const x = repo.commit('feat(calc): total');
    repo.write('src/b.mjs', 'export const b = 2;\n');
    repo.commit('fix(calc): b');

    const res = run(repo, ['refix', 'calc', x]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/b.mjs']);
    assert.equal(outLines(res).at(-1), `Review scope: ${x}..HEAD (1 files)`);
  } finally {
    repo.cleanup();
  }
});

test('[R137-08] refix excludes files that only arrived through a later merge of main', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    const x = repo.commit('feat(calc): total');
    git(repo, 'switch', 'main');
    repo.write('src/format.mjs', 'export const fmt = 2;\n');
    repo.commit('feat: format on main');
    git(repo, 'switch', 'workflow/calc-p04');
    mergeMain(repo);
    repo.write('src/b.mjs', 'export const b = 2;\n');
    repo.commit('fix(calc): b');

    const res = run(repo, ['refix', 'calc', x]);
    assert.equal(res.status, 0, all(res));
    assert.ok(fileLines(res).includes('file: src/b.mjs'), all(res));
    assert.ok(!all(res).includes('src/format.mjs'), all(res));
  } finally {
    repo.cleanup();
  }
});

test('[R137-09] merge prints only files whose merge resolution differs from main', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`; edit `src/tax.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    repo.write('src/tax.mjs', 'export const tax = 2;\n');
    repo.commit('feat(calc): total and tax');
    git(repo, 'switch', 'main');
    repo.write('src/tax.mjs', 'export const tax = 3;\n');
    repo.write('src/format.mjs', 'export const fmt = 2;\n');
    repo.commit('feat: tax and format on main');
    git(repo, 'switch', 'workflow/calc-p04');
    const m = mergeMain(repo, { 'src/tax.mjs': 'export const tax = 4;\n' });

    const res = run(repo, ['merge', 'calc', m]);
    assert.equal(res.status, 0, all(res));
    assert.deepEqual(fileLines(res), ['file: src/tax.mjs']);
    assert.equal(outLines(res).at(-1), 'Review scope: main..HEAD (1 files)');
  } finally {
    repo.cleanup();
  }
});

test('[R137-10] merge whose only changes are under .workflow exits 4 with no changed files', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`') });
  try {
    repo.write('src/total.mjs', 'export const total = 2;\n');
    repo.commit('feat(calc): total');
    git(repo, 'switch', 'main');
    repo.write('.workflow/notes.md', '# notes\n');
    repo.commit('docs: notes on main');
    git(repo, 'switch', 'workflow/calc-p04');
    const m = mergeMain(repo);

    const res = run(repo, ['merge', 'calc', m]);
    assert.equal(res.status, 4, all(res));
    assert.ok(all(res).includes('Review scope: no changed files'), all(res));
    assert.equal(fileLines(res).length, 0);
  } finally {
    repo.cleanup();
  }
});

test('[R137-11] sweep with HEAD on main exits 3 not on a Working Branch', () => {
  const repo = setup({ phase: '04', cards: buildCard('edit `src/total.mjs`'), branch: null });
  try {
    const res = run(repo, ['sweep', 'calc', 'P04']);
    assert.equal(res.status, 3, all(res));
    assert.ok(all(res).includes('Review scope stopped: not on a Working Branch'), all(res));
  } finally {
    repo.cleanup();
  }
});
