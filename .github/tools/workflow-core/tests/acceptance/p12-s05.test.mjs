import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-run.mjs';
const INSTRUCTIONS_FILE = ['AGENTS', 'md'].join('.');

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  }
  return res.stdout.trim();
};

const planText = (phaseBaseLine) => {
  const rows = [
    '# calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: gate P02',
    '- Tests locked: `abc1234`',
    '- Oracle: `tests/acceptance`',
  ];
  if (phaseBaseLine !== null) rows.push(phaseBaseLine);
  rows.push('- Reconciled: `abc1234`', '');
  return rows.join('\n');
};

function setupBranchFixture({ phaseBaseLine = '- Phase base: `abc1234`' } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.gitignore', 'reports/\n');
  repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - a\n');
  repo.write('.workflow/plans/calc/plan.md', planText(phaseBaseLine));
  repo.write(
    '.workflow/plans/calc/phase-02.md',
    [
      '# P02 - phase',
      '',
      '- **Outcome:** calc works',
      '- **Covers:** R1',
      '- **Gate:**',
      '  - suite: `node --test`',
      '  - mutation: fake-mut (fake-stack)',
      '',
    ].join('\n'),
  );
  repo.write('src/total.mjs', 'export const total = (a, b) => a + b;\n');
  repo.write('src/format.mjs', 'export const fmt = (n) => String(n);\n');
  repo.write('mutation.workflow.json', `${JSON.stringify({ addon: 'fake-mut' })}\n`);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync('reports/argv.json', JSON.stringify(process.argv.slice(2)));",
      'console.log(JSON.stringify({',
      "  files: ['src/total.mjs'],",
      '  unitSuites: [],',
      '  counts: { killed: 1, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      '  log: null,',
      '}));',
      '',
    ].join('\n'),
  );
  repo.commit('fixture: p12-s05');

  git(repo, 'switch', '-c', 'workflow/calc-p02');
  repo.write('src/total.mjs', 'export const total = (a, b) => a + b + 0;\n');
  repo.commit('feat(calc): update total');

  git(repo, 'switch', 'main');
  repo.write('src/format.mjs', 'export const fmt = (n) => `val:${n}`;\n');
  repo.commit('feat(calc): update format on main');

  git(repo, 'switch', 'workflow/calc-p02');
  git(repo, 'merge', '--no-edit', 'main');

  return repo;
}

function runMutationRun(repo, args = ['calc', 'P02']) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  return spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
}

test('[R137-01] mutation-run on Working Branch passes merge-base(main, HEAD) as --since excluding merged main files', () => {
  const repo = setupBranchFixture();
  try {
    const res = runMutationRun(repo, ['calc', 'P02']);
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const mergeBase = git(repo, 'merge-base', 'main', 'HEAD');
    const argv = JSON.parse(readFileSync(join(repo.dir, 'reports/argv.json'), 'utf8'));
    assert.deepEqual(argv.slice(-2), ['--since', mergeBase]);

    const changed = git(repo, 'diff', '--name-only', mergeBase, 'HEAD').split(/\r?\n/).filter(Boolean);
    assert.ok(changed.includes('src/total.mjs'), `expected src/total.mjs in diff, got ${changed}`);
    assert.ok(!changed.includes('src/format.mjs'), `expected src/format.mjs excluded from diff, got ${changed}`);
  } finally {
    repo.cleanup();
  }
});

test('[R137-02] mutation-run on Working Branch ignores Phase base ref and runs with no Phase base line', () => {
  const repo = setupBranchFixture({ phaseBaseLine: '- Phase base: `abc1234`' });
  try {
    const mergeBase = git(repo, 'merge-base', 'main', 'HEAD');

    const withPhaseBase = runMutationRun(repo, ['calc', 'P02']);
    assert.equal(withPhaseBase.status, 0, withPhaseBase.stderr || withPhaseBase.stdout);
    const argvWith = JSON.parse(readFileSync(join(repo.dir, 'reports/argv.json'), 'utf8'));
    assert.deepEqual(argvWith.slice(-2), ['--since', mergeBase]);
    assert.notEqual(argvWith.at(-1), 'abc1234');

    repo.write('.workflow/plans/calc/plan.md', planText(null));
    repo.commit('docs(calc): remove legacy phase base');

    const withoutPhaseBase = runMutationRun(repo, ['calc', 'P02']);
    assert.equal(withoutPhaseBase.status, 0, withoutPhaseBase.stderr || withoutPhaseBase.stdout);
    const argvWithout = JSON.parse(readFileSync(join(repo.dir, 'reports/argv.json'), 'utf8'));
    assert.deepEqual(argvWithout.slice(-2), ['--since', mergeBase]);
  } finally {
    repo.cleanup();
  }
});

test('[R137-03] pull-work SKILL.md Review diffs main...HEAD over pending Files and drops <Phase base>', () => {
  const skillLines = lines('.github/skills/pull-work/SKILL.md');
  const reviewStart = skillLines.findIndex((l) => l.startsWith('## Review'));
  assert.notEqual(reviewStart, -1, 'expected ## Review heading in pull-work SKILL.md');
  const nextHeading = skillLines.findIndex((l, i) => i > reviewStart && l.startsWith('## '));
  const reviewSection = skillLines.slice(reviewStart, nextHeading === -1 ? skillLines.length : nextHeading);

  assert.ok(
    reviewSection.some((l) => l.includes('review-scope.mjs')),
    'expected ## Review to contain `review-scope.mjs`',
  );
  assert.ok(
    !reviewSection.some((l) => l.includes('git diff main...HEAD -- <those files>')),
    'expected ## Review to have no line containing `git diff main...HEAD -- <those files>`',
  );
  assert.ok(
    !skillLines.some((l) => l.includes('<Phase base>')),
    'expected pull-work SKILL.md to have no line containing `<Phase base>`',
  );
});

test('[R137-04] PLAN-FORMAT marks Phase base legacy and work-planner SKILL stops writing it', () => {
  const planFormatLines = lines('.github/skills/work-planner/references/PLAN-FORMAT.md');
  assert.ok(
    planFormatLines.some((l) => l.startsWith('- `Phase base`') && l.includes('legacy')),
    'expected PLAN-FORMAT.md to have a line starting `- `Phase base`` containing `legacy`',
  );

  const workPlannerLines = lines('.github/skills/work-planner/SKILL.md');
  assert.ok(
    !workPlannerLines.some((l) => l.includes('`Phase base` to')),
    'expected work-planner SKILL.md to have no line containing `` `Phase base` to ``',
  );
});
