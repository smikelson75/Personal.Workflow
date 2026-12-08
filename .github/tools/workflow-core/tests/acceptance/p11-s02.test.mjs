import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';

const specText = (version) => `# Behavior Spec - Demo

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = (next, reconciled) => `# Plan - demo

## Current state

- harness: something
- suite baseline: something
- in place: something
${reconciled ? `- Reconciled: \`${reconciled}\`\n` : ''}- gap to spec: none
- Next: ${next}
`;

const phaseText = (cards) =>
  `# Phase\n\n${cards
    .map(
      ([id, kind]) =>
        `## ${id} - card\n\n- **Kind:** ${kind}\n- **Files:** none\n- **Acceptance tests:** \`tests/${id}.test.mjs\`\n`,
    )
    .join('\n')}`;

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(repo, ...args) {
  return spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
}

function gitOk(repo, ...args) {
  const res = git(repo, ...args);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function setup({ glossary = true, specs = {}, plans = {}, extraFiles = {} } = {}) {
  const repo = tempRepo();
  gitOk(repo, 'config', 'user.name', 't');
  gitOk(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  if (glossary) repo.write('.workflow/language.md', '# Glossary\n');
  for (const [rel, text] of Object.entries(extraFiles)) {
    repo.write(rel, text);
  }
  for (const [slug, version] of Object.entries(specs)) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(version));
  }
  const specCommit = repo.commit('docs: specs');
  for (const [slug, plan] of Object.entries(plans)) {
    const { next, reconciled = true, phases = {} } = plan;
    const sha = reconciled === true ? specCommit : reconciled === false ? null : reconciled;
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(next, sha));
    for (const [file, cards] of Object.entries(phases)) {
      repo.write(`.workflow/plans/${slug}/${file}`, phaseText(cards));
    }
  }
  repo.commit('docs: plans');
  return { repo, specCommit };
}

test('[R133-01] detached HEAD stops pull-work and work-planner without changes', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    gitOk(repo, 'checkout', '--detach', 'HEAD');
    const headBefore = gitOk(repo, 'rev-parse', 'HEAD');
    const statusBefore = gitOk(repo, 'status', '--porcelain');

    const pw = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(pw.status, 3);
    assert.deepEqual(lineList(pw.stdout), [
      'Detached HEAD stops /pull-work: switch to main or a Working Branch and rerun.',
    ]);

    const wp = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(wp.status, 3);
    assert.deepEqual(lineList(wp.stdout), [
      'Detached HEAD stops /work-planner: switch to main or a Working Branch and rerun.',
    ]);

    assert.equal(gitOk(repo, 'rev-parse', 'HEAD'), headBefore);
    assert.equal(gitOk(repo, 'status', '--porcelain'), statusBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R133-02] missing local main branch stops pull-work without changes', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    gitOk(repo, 'branch', '-m', 'main', 'trunk');
    const headBefore = gitOk(repo, 'rev-parse', 'HEAD');
    const statusBefore = gitOk(repo, 'status', '--porcelain');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      "Branch 'main' not found: /pull-work requires a local 'main' branch.",
    ]);

    assert.equal(gitOk(repo, 'branch', '--show-current'), 'trunk');
    assert.equal(gitOk(repo, 'rev-parse', 'HEAD'), headBefore);
    assert.equal(gitOk(repo, 'status', '--porcelain'), statusBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R134-01] merge in progress stops work-planner with conflict details intact', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
    extraFiles: { 'src/parser.mjs': 'export const x = 1;\n' },
  });
  try {
    gitOk(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('src/parser.mjs', 'export const x = 2;\n');
    repo.commit('feat(calc): branch edit');

    gitOk(repo, 'switch', 'main');
    repo.write('src/parser.mjs', 'export const x = 3;\n');
    repo.commit('feat(calc): main edit');

    gitOk(repo, 'switch', 'workflow/calc-p02');
    const merge = git(repo, 'merge', 'main');
    assert.notEqual(merge.status, 0);

    const mergeHeadBefore = gitOk(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
    const headBefore = gitOk(repo, 'rev-parse', 'HEAD');
    const statusBefore = gitOk(repo, 'status', '--porcelain');
    const parserBefore = readFileSync(join(repo.dir, 'src/parser.mjs'), 'utf8');
    assert.match(parserBefore, /<<<<<<<|=======|>>>>>>>/);

    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Merge in progress stops /work-planner on workflow/calc-p02:',
      '- src/parser.mjs',
      'Resolve the conflicts, commit the merge, then rerun /work-planner calc.',
    ]);

    assert.equal(gitOk(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'), mergeHeadBefore);
    assert.equal(gitOk(repo, 'rev-parse', 'HEAD'), headBefore);
    assert.equal(gitOk(repo, 'status', '--porcelain'), statusBefore);
    assert.equal(readFileSync(join(repo.dir, 'src/parser.mjs'), 'utf8'), parserBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R93-11] bug redirect precedes the branch step on detached HEAD', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    gitOk(repo, 'checkout', '--detach', 'HEAD');
    const res = repo.run(ROUTE, ['pull-work', 'calc', 'bug: total ignores negatives']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Planning is due: defect report.',
      'Continue: run /work-planner calc bug: total ignores negatives in a fresh Conversation.',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R94-21] Glossary check precedes the branch step on detached HEAD', () => {
  const { repo } = setup({
    glossary: false,
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    gitOk(repo, 'checkout', '--detach', 'HEAD');
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /work-planner.',
    ]);
  } finally {
    repo.cleanup();
  }
});
