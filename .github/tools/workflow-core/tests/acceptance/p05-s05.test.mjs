import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';
const GLOSSARY_TEXT = '# Language\n\n- Plan: the ordered cards.\n';
const SPEC_TEXT = '# Behavior Spec - Demo\n\n## Requirements\n\n### R1 - a\n- Rules:\n  - v1\n';

const planText = (next, reconciled) => `# Plan - demo

## Current state

- harness: something
- suite baseline: something
- in place: something
${reconciled ? `- Reconciled: \`${reconciled}\`\n` : ''}- gap to spec: none
- Next: ${next}
`;

const phaseText = (n, cards) =>
  `# P0${n} - demo phase\n\n${cards
    .map(
      (c) =>
        `## ${c.id} - ${c.name ?? 'card'}\n\n- **Kind:** ${c.kind}\n- **Files:** ${c.files ?? 'none'}\n- **Acceptance tests:** ${c.tests ?? 'none'}\n`,
    )
    .join('\n')}`;

// Commits Glossary and spec, then the plan reconciled at the spec commit (and any extra files).
function setup({ slugs = ['calc'], next, glossary = true, extra = {} } = {}) {
  const repo = tempRepo();
  if (glossary) repo.write('.workflow/language.md', GLOSSARY_TEXT);
  for (const slug of slugs) repo.write(`.workflow/specs/${slug}-spec.md`, SPEC_TEXT);
  const specCommit = repo.commit('docs: spec');
  if (next !== undefined) {
    for (const slug of slugs) repo.write(`.workflow/plans/${slug}/plan.md`, planText(next, specCommit));
  }
  for (const [rel, text] of Object.entries(extra)) repo.write(rel, text);
  repo.commit('docs: plan');
  return { repo, specCommit };
}

const git = (repo, ...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
const snapshot = (repo) => ({
  head: git(repo, 'rev-parse', 'HEAD'),
  status: git(repo, 'status', '--porcelain'),
});

function treeContents(dir, rel = '') {
  const out = {};
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, treeContents(dir, childRel));
    else out[childRel] = readFileSync(join(dir, childRel), 'utf8');
  }
  return out;
}

const out = (...ls) => `${ls.join('\n')}\n`;
const cont = (rest) => `Continue: run /work-planner ${rest} in a fresh Conversation.`;

test('[R93-01] phase review due redirects to /work-planner and changes nothing', () => {
  const testPath = '.github/tools/demo/tests/p03-s01.test.mjs';
  const { repo } = setup({
    next: 'phase review P03',
    extra: { '.workflow/plans/calc/phase-03.md': phaseText(3, [{ id: 'S01', kind: 'build', tests: `\`${testPath}\`` }]) },
  });
  try {
    repo.write(testPath, 'x\n');
    const before = snapshot(repo);
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout, out('Planning is due for calc: Next: phase review P03.', cont('calc')));
    assert.deepEqual(snapshot(repo), before);
  } finally {
    repo.cleanup();
  }
});

test('[R93-02] a bug report with a slug redirects to /work-planner', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc', 'bug: total ignores negatives']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      res.stdout,
      out('Planning is due: defect report.', cont('calc bug: total ignores negatives')),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R93-03] a bug report without a slug or plans redirects without a slug', () => {
  const { repo } = setup({ slugs: [] });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'bug: fix totals']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[1], cont('bug: fix totals'));
    assert.equal(res.stdout.split('\n')[0], 'Planning is due: defect report.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-04] an empty bug description is a usage error naming /work-planner', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'bug:']);
    assert.equal(res.status, 2);
    assert.equal(res.stdout, '');
    assert.equal(res.stderr.trim(), '/work-planner [<slug>] bug: <description>');
  } finally {
    repo.cleanup();
  }
});

test('[R93-05] a spec with no Plan redirects to /work-planner', () => {
  const { repo } = setup({ slugs: ['report'] });
  try {
    const res = repo.run(ROUTE, ['pull-work']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout, out('Planning is due for report: the spec has no Plan.', cont('report')));
  } finally {
    repo.cleanup();
  }
});

test('[R93-06] a done Plan whose spec changed redirects to /work-planner', () => {
  const { repo } = setup({ next: 'done' });
  try {
    repo.write('.workflow/specs/calc-spec.md', `${SPEC_TEXT}  - v2\n`);
    repo.commit('docs(calc): amend spec');
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[0], 'Planning is due for calc: the spec changed since the Plan last reconciled.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-07] an unbuilt setup Card redirects to /work-planner', () => {
  const { repo } = setup({
    next: 'P01 S01',
    extra: { '.workflow/plans/calc/phase-01.md': phaseText(1, [{ id: 'S01', kind: 'setup', files: 'create `scripts/setup.sh`' }]) },
  });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[0], 'Planning is due for calc: setup Card S01 is not built.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-08] Next plan PNN redirects to /work-planner', () => {
  const { repo } = setup({ next: 'plan P04' });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[0], 'Planning is due for calc: Next: plan P04.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-09] a blocked part redirects to /work-planner', () => {
  const { repo } = setup({
    next: 'P02 S05; blocked S04 - pointer missing',
    extra: {
      '.workflow/plans/calc/phase-02.md': phaseText(2, [
        { id: 'S04', kind: 'build' },
        { id: 'S05', kind: 'build' },
      ]),
    },
  });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[0], 'Planning is due for calc: Next: blocked S04.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-10] a missing Glossary stops /pull-work with the Glossary message', () => {
  const { repo } = setup({ next: 'P02 S03', glossary: false });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      res.stdout,
      out('Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /pull-work.'),
    );
  } finally {
    repo.cleanup();
  }
});

test('[Q-redirect-cost] a redirect is two lines and changes nothing', () => {
  const { repo } = setup({ next: 'plan P04' });
  try {
    repo.write('notes.txt', 'scratch\n');
    const before = snapshot(repo);
    const filesBefore = treeContents(repo.dir);
    const res = repo.run(ROUTE, ['pull-work']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout, out('Planning is due for calc: Next: plan P04.', cont('calc')));
    assert.equal(res.stdout.split('\n').filter((l) => l !== '').length, 2);
    assert.deepEqual(snapshot(repo), before);
    assert.deepEqual(treeContents(repo.dir), filesBefore);
  } finally {
    repo.cleanup();
  }
});
