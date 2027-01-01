// Locked unit suite for the cases of P12 S03 that prove only the landing subject, the printed lines, and the synced
// plan text, over an in-memory repository. A run of `land.mjs` is `landCommand(['land', 'calc'], port)`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryLanding } from '../support/landing-memory.mjs';

const landing = await import('../../../../skills/pull-work/scripts/land-command-core.mjs').catch(() => ({}));

// Moved from acceptance/p12-s03.test.mjs.
const specText = (slug, version) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = ({
  slug,
  lane = 'standard',
  reconciled,
  testsLocked,
  next,
  phaseBase = null,
  phases,
  carryForward = null,
}) => {
  const lines = [
    `# Plan - ${slug}`,
    '',
    '## Phases',
    '',
    '| Phase | Name | Status | Covers |',
    '| --- | --- | --- | --- |',
    ...phases.map(([id, name, status, covers]) => `| ${id} | ${name} | ${status} | ${covers} |`),
    '',
    '## Current state',
    '',
    `- Lane: ${lane}`,
    `- Reconciled: \`${reconciled}\``,
    `- Tests locked: ${testsLocked}`,
    `- Next: ${next}`,
  ];
  if (phaseBase !== null) {
    lines.push(`- Phase base: \`${phaseBase}\``);
  }
  if (carryForward !== null) {
    lines.push('', '## Carry-forward', '', ...carryForward);
  }
  lines.push('');
  return lines.join('\n');
};

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

// `git switch -c <name>`.
const cut = (repo, name) => {
  repo.branch(name);
  repo.checkout(name);
};

// The 7-character hash of the commit `back` first parents before `ref`.
const short7 = (repo, ref = 'HEAD', back = 0) => repo.log(ref)[back].hash.slice(0, 7);

const readPlan = (repo, slug) => repo.port.read(`.workflow/plans/${slug}/plan.md`);

function initRepo() {
  const repo = memoryLanding();
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.commit('chore: init');
  return repo;
}

test('[R135-07] land skips ref-sync commit on small-lane branch with none (small lane)', () => {
  const repo = initRepo();
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  repo.commit('docs(calc): spec');
  const spec7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      lane: 'small',
      reconciled: spec7,
      testsLocked: 'none (small lane)',
      next: 'P01 S01',
      phases: [['P01', 'first', 'in progress', 'R1']],
    }),
  );
  repo.commit('docs(calc): plan');

  cut(repo, 'workflow/calc-p01');
  repo.write('src/calc.mjs', 'export const calc = () => 1;\n');
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      lane: 'small',
      reconciled: spec7,
      testsLocked: 'none (small lane)',
      next: 'done',
      phases: [['P01', 'first', 'completed', 'R1']],
    }),
  );
  repo.commit('feat(calc): complete P01');

  const res = landing.landCommand(['land', 'calc'], repo.port);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(repo.branchName(), 'main');
  assert.equal(repo.log('main')[0].message, 'feat(calc): land P01');
  const m7 = short7(repo, 'main');
  assert.match(readPlan(repo, 'calc'), /^- Tests locked: none \(small lane\)$/m);
  assert.equal(repo.hash('workflow/calc-p01'), null);
  assert.deepEqual(lineList(res.stdout), [
    `Landed: ${m7} feat(calc): land P01`,
    'Ref sync: none',
    'Deleted branch: workflow/calc-p01',
  ]);
});

test('[R135-08] land updates both Plans to M7 in one multi-Product ref-sync commit', () => {
  const repo = initRepo();
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  repo.write('.workflow/specs/tax-spec.md', specText('tax', 'v1'));
  repo.commit('docs: specs');
  const spec7 = short7(repo);
  repo.write('tests/locked.test.mjs', 'test\n');
  repo.commit('test: lock');
  const lock7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'plan P02',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'planned', 'R1'],
      ],
    }),
  );
  repo.write(
    '.workflow/plans/tax/plan.md',
    planText({
      slug: 'tax',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'plan P11',
      phases: [
        ['P10', 'tenth', 'completed', 'R1'],
        ['P11', 'eleventh', 'planned', 'R1'],
      ],
    }),
  );
  repo.commit('docs: plans');

  cut(repo, 'workflow/shared-p11');
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'done',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'completed', 'R1'],
      ],
    }),
  );
  repo.write(
    '.workflow/plans/tax/plan.md',
    planText({
      slug: 'tax',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'done',
      phases: [
        ['P10', 'tenth', 'completed', 'R1'],
        ['P11', 'eleventh', 'completed', 'R1'],
      ],
    }),
  );
  repo.commit('feat: complete calc P02 and tax P11');

  const res = landing.landCommand(['land', 'calc'], repo.port);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(repo.branchName(), 'main');
  assert.equal(repo.log('main')[1].message, 'feat: land calc P02, tax P11');
  assert.equal(repo.log('main')[0].message, 'docs: sync plan refs after landing');
  const m7 = short7(repo, 'main', 1);
  const r7 = short7(repo, 'main');
  assert.match(readPlan(repo, 'calc'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
  assert.match(readPlan(repo, 'tax'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
  assert.equal(repo.hash('workflow/shared-p11'), null);
  assert.deepEqual(lineList(res.stdout), [
    `Landed: ${m7} feat: land calc P02, tax P11`,
    `Ref sync: ${r7} docs: sync plan refs after landing`,
    'Deleted branch: workflow/shared-p11',
  ]);
});

test('[R135-09] land keeps Next: carry-forward and Carry-forward bullet verbatim', () => {
  const repo = initRepo();
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  repo.commit('docs(calc): spec');
  const spec7 = short7(repo);
  repo.write('tests/p01.test.mjs', 'test\n');
  repo.commit('test(calc): lock');
  const lock7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'plan P02',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'planned', 'R1'],
      ],
    }),
  );
  repo.commit('docs(calc): plan');

  cut(repo, 'workflow/calc-p02');
  const bullet = '- P02 -> P03: carry closing hold for formatter';
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'carry-forward',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'completed', 'R1'],
      ],
      carryForward: [bullet],
    }),
  );
  repo.commit('feat(calc): complete P02 with carry-forward');

  const res = landing.landCommand(['land', 'calc'], repo.port);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(repo.branchName(), 'main');
  const plan = readPlan(repo, 'calc');
  assert.match(plan, /^- Next: carry-forward$/m);
  assert.ok(plan.includes(bullet), `expected bullet verbatim in plan:\n${plan}`);
  assert.equal(repo.hash('workflow/calc-p02'), null);
});

test('[R135-10] land formats multi-phase subject P02-P03 and drops branch-only Phase base line', () => {
  const repo = initRepo();
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  repo.commit('docs(calc): spec');
  const spec7 = short7(repo);
  repo.write('tests/p01.test.mjs', 'test\n');
  repo.commit('test(calc): lock');
  const lock7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'plan P02',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'planned', 'R1'],
        ['P03', 'third', 'planned', 'R1'],
      ],
    }),
  );
  repo.commit('docs(calc): plan');

  cut(repo, 'workflow/calc-p02');
  repo.write('src/p02.mjs', 'export const p02 = 2;\n');
  repo.commit('feat(calc): p02 work');
  const branchBase7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'done',
      phaseBase: branchBase7,
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'completed', 'R1'],
        ['P03', 'third', 'completed', 'R1'],
      ],
    }),
  );
  repo.commit('feat(calc): complete P02 and P03');

  const res = landing.landCommand(['land', 'calc'], repo.port);
  assert.equal(res.code, 0, res.stderr);
  assert.equal(repo.branchName(), 'main');
  assert.equal(repo.log('main')[1].message, 'feat(calc): land P02-P03');
  const m7 = short7(repo, 'main', 1);
  const plan = readPlan(repo, 'calc');
  assert.doesNotMatch(plan, /^- Phase base:/m);
  assert.match(plan, new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
});
