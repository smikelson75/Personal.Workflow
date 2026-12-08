import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
const head = (repo) =>
  spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo.dir, encoding: 'utf8' }).stdout.trim();

// Builds a valid repo. specs: slug -> version. plans: slug -> { next, reconciled, phases }.
// reconciled: true (spec commit, default), false (no line), or a sha string.
function setup({ glossary = true, specs = {}, plans = {} } = {}) {
  const repo = tempRepo();
  repo.write('README.md', 'demo\n');
  if (glossary) repo.write('.workflow/language.md', '# Glossary\n');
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

test('[R94-07] work-planner with an invalid argument prints the usage and changes nothing', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03' } },
  });
  try {
    const before = head(repo);
    const res = repo.run(ROUTE, ['work-planner', 'plan', 'v1']);
    assert.equal(res.status, 2);
    assert.equal(res.stdout, '');
    assert.deepEqual(lineList(res.stderr), ['/work-planner [<slug>] bug: <description>']);
    assert.equal(head(repo), before);
  } finally {
    repo.cleanup();
  }
});

test('[R94-08] a missing Glossary stops work-planner', () => {
  const { repo } = setup({
    glossary: false,
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03' } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /work-planner.',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R94-09] a blocked Next selects revise', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'blocked S04' } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(
      res.stdout.trim(),
      '{"command":"work-planner","slug":"calc","bug":null,"mode":"revise","next":"blocked S04"}',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R94-13] a spec committed after the reconcile point selects reconcile', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'phase review P03' } },
  });
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('v2'));
    repo.commit('docs(calc): amend spec');
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'reconcile');
  } finally {
    repo.cleanup();
  }
});

test('[R94-14] a spec with no plan selects plan with a null next', () => {
  const { repo } = setup({ specs: { calc: 'v1' } });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.mode, 'plan');
    assert.equal(out.next, null);
  } finally {
    repo.cleanup();
  }
});

test('[R94-15] no spec and no plan stops with the brain-storm line', () => {
  const { repo } = setup();
  try {
    const res = repo.run(ROUTE, ['work-planner']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), ['No Behavior Spec or Plan found. Run /brain-storm to start.']);
  } finally {
    repo.cleanup();
  }
});

test('[R92-01] work-planner with an executable Next prints Nothing to plan and the Continue line', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Nothing to plan for calc: Next: P02 S03.',
      'Continue: run /pull-work calc in a fresh Conversation.',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R92-02] work-planner with a done Plan reports it complete', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'done' } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), ['The calc Plan is complete (Next: done).']);
  } finally {
    repo.cleanup();
  }
});

test('[R92-03] pull-work with a build Card Next selects dispatch', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    spawnSync('git', ['switch', '-c', 'workflow/calc-p02'], { cwd: repo.dir });
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'dispatch');
  } finally {
    repo.cleanup();
  }
});

test('[R20-11] a done Plan with no Reconciled line selects reconcile', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'done', reconciled: false } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'reconcile');
  } finally {
    repo.cleanup();
  }
});

test('[R20-12] several candidates ask the Developer to choose', () => {
  const { repo } = setup({
    specs: { calc: 'v1', report: 'v1', old: 'v1' },
    plans: {
      calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } },
      old: { next: 'done' },
    },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner']);
    assert.equal(res.status, 4);
    assert.deepEqual(lineList(res.stdout), ['calc\tP02 S03', 'report\tno plan']);
  } finally {
    repo.cleanup();
  }
});

test('[R20-13] a plan with no spec reports the missing spec', () => {
  const { repo } = setup({ plans: { calc: { next: 'P02 S03' } } });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), ['The spec for calc is missing: run /behavior-spec calc.']);
  } finally {
    repo.cleanup();
  }
});

test('[R21-13] a bug with no slug selects the only plan and selects defect', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'done' } },
  });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'bug:', 'total', 'ignores', 'negatives']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.mode, 'defect');
    assert.equal(out.slug, 'calc');
    assert.equal(out.bug, 'total ignores negatives');
  } finally {
    repo.cleanup();
  }
});

test('[R21-14] a defect report with no plan stops', () => {
  const { repo } = setup({ specs: { calc: 'v1' } });
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc', 'bug:', 'x']);
    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), ['No Plan for calc: a defect report needs a Plan.']);
  } finally {
    repo.cleanup();
  }
});
