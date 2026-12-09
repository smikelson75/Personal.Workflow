import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RETIRE_APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const RECONCILE_CHECK = '.github/skills/pull-work/scripts/reconcile-check.mjs';
const GUARD_HOOK = '.github/hooks/scripts/guard-locked-tests.mjs';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function setupFoldRepo({ preCreateDest = false, withSiblingLock = false } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nRefers to glossary-alignment.\n');
  repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nCore session.\n');

  repo.write(
    '.workflow/specs/glossary-alignment-spec.md',
    [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Sources',
      '- context-2026-11-20-1000.md',
      '',
      '## Requirements',
      '### R32 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md`.',
      '',
      '### R33 - Guide prose uses canonical terms',
      '- Rules:',
      '  - Check `docs/guide.md` prose.',
      '',
      '## Quality Thresholds',
      '- Term coverage (R32) -> 100% of skill files.',
      '- Guide coverage (R33) -> 100% of guides.',
      '',
      '## External Constraints',
      '- Node built-ins only (R32).',
      '',
      '## Left To Planning',
      '- Decide script layout (R32).',
      '',
      '## Assumptions',
      '- Glossary exists (R32).',
      '',
    ].join('\n'),
  );

  repo.write(
    '.workflow/specs/workflow-core-spec.md',
    [
      '# Behavior Spec - workflow-core',
      '',
      '## Sources',
      '- context-2026-10-01-0900.md',
      '',
      '## Requirements',
      '### R1 - Core routing',
      '- Rules:',
      '  - `.github/skills/work-planner/SKILL.md` coordinates routing.',
      '  - Companion spec: `glossary-alignment-spec.md`.',
      '',
      '### R50 - Later core rule',
      '- Rules:',
      '  - Core invariant.',
      '',
      '## Quality Thresholds',
      '- Existing threshold (R1).',
      '',
      '## External Constraints',
      '- Existing constraint (R1).',
      '',
      '## Left To Planning',
      '- Existing planning note (R1).',
      '',
      '## Assumptions',
      '- Existing assumption (R1).',
      '',
    ].join('\n'),
  );

  repo.write('tests/ga/s01.test.mjs', "test('[R32-01] a', () => {});\n");
  repo.write('tests/ga/drop.test.mjs', "test('[R33-01] b', () => {});\n");
  repo.write('.github/tools/workflow-core/tests/acceptance/p01.test.mjs', "test('[R1-01] ok', () => {});\n");
  if (preCreateDest) {
    repo.write(
      '.github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs',
      "test('[R99-01] existing', () => {});\n",
    );
  }

  if (withSiblingLock) {
    repo.write(
      '.workflow/specs/sibling-prod-spec.md',
      '# Behavior Spec - sibling-prod\n\n## Requirements\n### R60 - Sibling\n',
    );
    repo.write('tests/sibling/s01.test.mjs', "test('[R60-01] ok', () => {});\n");
  }

  repo.write('docs/guide.md', '# Guide\n\n<!-- tracked-doc: glossary-alignment, other-prod -->\n');
  repo.write('.workflow/adr/0001.md', '# ADR 1\n\nRefers to glossary-alignment.\n');
  repo.write('.workflow/incubations/idea.md', '# Idea\n\nRefers to glossary-alignment.\n');
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write(
    '.workflow/plans/glossary-alignment/plan.md',
    [
      '# glossary-alignment plan',
      '',
      '- Spec: [glossary-alignment-spec.md](../../specs/glossary-alignment-spec.md)',
      '- Next: done',
      '- Oracle: `tests/ga`',
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R32, R33 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: plan P16',
      '- Oracle: `.github/tools/workflow-core/tests`',
      `- Tests locked: \`${sha}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P15 | Refresh | completed | R1 | |',
      '',
    ].join('\n'),
  );
  if (withSiblingLock) {
    repo.write(
      '.workflow/plans/sibling-prod/plan.md',
      [
        '# sibling-prod plan',
        '',
        '- Spec: [sibling-prod-spec.md](../../specs/sibling-prod-spec.md)',
        '- Next: done',
        '- Oracle: `tests/sibling`',
        `- Tests locked: \`${sha}\``,
        `- Reconciled: \`${sha}\``,
        '',
      ].join('\n'),
    );
  }
  repo.commit('chore: init plans');
  return repo;
}

function setupRetireRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write(
    '.workflow/specs/calc-spec.md',
    '# Behavior Spec - calc\n\n## Requirements\n### R1 - Calc CLI\n- Rules:\n  - Runs `calc.mjs`.\n',
  );
  repo.write(
    '.workflow/specs/workflow-core-spec.md',
    '# Behavior Spec - workflow-core\n\n## Requirements\n### R10 - Core\n',
  );
  repo.write('tests/shared/a.test.mjs', "test('[R1-01] shared', () => {});\n");
  repo.write('tests/calc/c.test.mjs', "test('[R1-02] calc', () => {});\n");
  repo.write('docs/walkthrough.md', '# Walkthrough\n\n<!-- tracked-doc: calc, workflow-core -->\n');
  repo.write('docs/only-calc.md', '# Only calc\n\n<!-- tracked-doc: calc -->\n');
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Next: done',
      '- Oracle: `tests/shared/a.test.mjs`, `tests/calc`',
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: plan P02',
      '- Oracle: `tests/shared`',
      `- Tests locked: \`${sha}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R10 | |',
      '',
    ].join('\n'),
  );
  repo.commit('chore: init plans');
  return repo;
}

test('[R142-03] fold into target commits once on retire branch, moves R#s/suites/docs/sweeps, and keeps main/locks/sessions intact', () => {
  const repo = setupFoldRepo();
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const planTextBefore = readFileSync(join(repo.dir, '.workflow/plans/workflow-core/plan.md'), 'utf8');
    const lockedLineBefore = planTextBefore.split(/\r?\n/).find((l) => /^- Tests locked:/.test(l));
    const sessionBefore = readFileSync(join(repo.dir, '.workflow/sessions/context-2026-11-20-1000.md'), 'utf8');
    const adrBefore = readFileSync(join(repo.dir, '.workflow/adr/0001.md'), 'utf8');
    const incBefore = readFileSync(join(repo.dir, '.workflow/incubations/idea.md'), 'utf8');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);

    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-glossary-alignment');
    assert.equal(git(repo, 'rev-parse', 'main'), mainSha);
    assert.equal(git(repo, 'rev-list', '--count', 'main..HEAD'), '1');
    assert.equal(
      git(repo, 'log', '-1', '--format=%s'),
      'refactor: fold glossary-alignment into workflow-core',
    );

    assert.equal(existsSync(join(repo.dir, '.workflow/specs/glossary-alignment-spec.md')), false);
    assert.equal(existsSync(join(repo.dir, '.workflow/plans/glossary-alignment/plan.md')), false);
    assert.equal(existsSync(join(repo.dir, 'tests/ga/drop.test.mjs')), false);
    assert.equal(existsSync(join(repo.dir, 'tests/ga/s01.test.mjs')), false);
    assert.equal(
      readFileSync(join(repo.dir, '.workflow/sessions/context-2026-11-20-1000.md'), 'utf8'),
      sessionBefore,
    );

    const targetSpec = readFileSync(join(repo.dir, '.workflow/specs/workflow-core-spec.md'), 'utf8');
    const idxR1 = targetSpec.indexOf('### R1 - Core routing');
    const idxR32 = targetSpec.indexOf('### R32 - Skill files use canonical terms');
    const idxR50 = targetSpec.indexOf('### R50 - Later core rule');
    assert.ok(idxR1 !== -1 && idxR32 !== -1 && idxR50 !== -1, 'expected R1, R32, R50 in target spec');
    assert.ok(idxR1 < idxR32 && idxR32 < idxR50, 'expected ascending R# order');
    assert.ok(targetSpec.includes('- Term coverage (R32) -> 100% of skill files.'), targetSpec);
    assert.ok(!targetSpec.includes('- Guide coverage (R33)'), targetSpec);
    assert.ok(targetSpec.includes('- Node built-ins only (R32).'), targetSpec);
    assert.ok(targetSpec.includes('- Decide script layout (R32).'), targetSpec);
    assert.ok(targetSpec.includes('- Glossary exists (R32).'), targetSpec);
    assert.ok(targetSpec.includes('- context-2026-11-20-1000.md'), targetSpec);
    assert.ok(!/\b(from|inherited|formerly)\b/i.test(targetSpec), 'must not contain origin notes');
    assert.ok(!targetSpec.includes('glossary-alignment-spec.md'), 'sweep ref must be updated/removed');

    const movedSuite = '.github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs';
    assert.equal(existsSync(join(repo.dir, movedSuite)), true);

    const rec = repo.run(RECONCILE_CHECK, ['status', 'workflow-core']);
    assert.equal(rec.status, 0, rec.stderr);
    assert.equal(rec.stdout.trim(), 'unchanged');

    const targetPlan = readFileSync(join(repo.dir, '.workflow/plans/workflow-core/plan.md'), 'utf8');
    const lockedLineAfter = targetPlan.split(/\r?\n/).find((l) => /^- Tests locked:/.test(l));
    assert.equal(lockedLineAfter, lockedLineBefore);
    const oracleLine = targetPlan.split(/\r?\n/).find((l) => /^- Oracle:/.test(l)) ?? '';
    assert.ok(
      oracleLine.includes('.github/tools/workflow-core/tests'),
      `expected target Oracle to cover moved suite: ${oracleLine}`,
    );

    const guide = readFileSync(join(repo.dir, 'docs/guide.md'), 'utf8');
    assert.ok(guide.includes('<!-- tracked-doc: workflow-core, other-prod -->'), guide);

    assert.equal(readFileSync(join(repo.dir, '.workflow/adr/0001.md'), 'utf8'), adrBefore);
    assert.equal(readFileSync(join(repo.dir, '.workflow/incubations/idea.md'), 'utf8'), incBefore);
    assert.ok(res.stdout.includes('.workflow/adr/0001.md'), res.stdout);
    assert.ok(res.stdout.includes('.workflow/incubations/idea.md'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R142-04] 0-target retire drops outgoing files with zero tombstones, keeps shared Oracle, and strips Keep tags', () => {
  const repo = setupRetireRepo();
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const sharedBefore = readFileSync(join(repo.dir, 'tests/shared/a.test.mjs'), 'utf8');

    const res = repo.run(RETIRE_APPLY, ['apply', 'calc']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);

    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-calc');
    assert.equal(git(repo, 'rev-parse', 'main'), mainSha);
    assert.equal(git(repo, 'rev-list', '--count', 'main..HEAD'), '1');
    assert.equal(git(repo, 'log', '-1', '--format=%s'), 'refactor: retire calc');

    assert.equal(existsSync(join(repo.dir, '.workflow/specs/calc-spec.md')), false);
    assert.equal(existsSync(join(repo.dir, '.workflow/plans/calc/plan.md')), false);
    assert.equal(existsSync(join(repo.dir, 'tests/calc/c.test.mjs')), false);
    assert.equal(readFileSync(join(repo.dir, 'tests/shared/a.test.mjs'), 'utf8'), sharedBefore);

    const walkthrough = readFileSync(join(repo.dir, 'docs/walkthrough.md'), 'utf8');
    assert.ok(walkthrough.includes('<!-- tracked-doc: workflow-core -->'), walkthrough);
    const onlyCalc = readFileSync(join(repo.dir, 'docs/only-calc.md'), 'utf8');
    assert.ok(!onlyCalc.includes('tracked-doc:'), onlyCalc);

    const wfFiles = git(repo, 'ls-files', '.workflow').split(/\r?\n/).filter(Boolean);
    for (const rel of wfFiles) {
      const content = readFileSync(join(repo.dir, rel), 'utf8');
      assert.ok(!/\bcalc\b/.test(content), `unexpected tombstone reference to calc in ${rel}`);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R142-05] guard-locked-tests denies sibling locked edit and allows new moved suite path during fold', () => {
  const repo = setupFoldRepo({ withSiblingLock: true });
  try {
    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);

    const invokeGuard = (relPath) => {
      const payload = JSON.stringify({
        toolName: 'edit',
        toolArgs: { path: relPath },
        cwd: repo.dir,
      });
      const out = spawnSync(process.execPath, [join(repoRoot, GUARD_HOOK)], {
        cwd: repo.dir,
        input: payload,
        encoding: 'utf8',
      });
      assert.equal(out.status, 0, out.stderr);
      return JSON.parse(out.stdout);
    };

    const siblingRes = invokeGuard('tests/sibling/s01.test.mjs');
    assert.equal(siblingRes.permissionDecision, 'deny');

    const movedRes = invokeGuard('.github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs');
    assert.notEqual(movedRes.permissionDecision, 'deny');
  } finally {
    repo.cleanup();
  }
});

test('[R142-06] existing destPath stops with retire-step-failed, rolls back, deletes branch, and leaves main clean', () => {
  const repo = setupFoldRepo({ preCreateDest: true });
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 3, `expected exit 3, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('retire-step-failed'), res.stdout);
    assert.ok(
      res.stdout.includes('.github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs'),
      res.stdout,
    );

    assert.equal(git(repo, 'branch', '--show-current'), 'main');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), mainSha);
    assert.equal(git(repo, 'branch', '--list', 'workflow/retire-glossary-alignment'), '');
    assert.equal(git(repo, 'status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R142-07] failing commit-msg hook exits 5 hook-rejected and rolls back; retrying with passing --subject succeeds', () => {
  const repo = setupFoldRepo();
  try {
    const mainSha = git(repo, 'rev-parse', 'HEAD');
    const hookPath = join(repo.dir, '.git', 'hooks', 'commit-msg');
    writeFileSync(
      hookPath,
      '#!/bin/sh\nif ! grep -q "APPROVED" "$1"; then\n  echo "missing APPROVED token" >&2\n  exit 1\nfi\n',
    );
    chmodSync(hookPath, 0o755);

    const failRes = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(failRes.status, 5, `expected exit 5, stdout: ${failRes.stdout}\nstderr: ${failRes.stderr}`);
    assert.ok(failRes.stdout.includes('hook-rejected'), failRes.stdout);
    assert.ok(failRes.stdout.includes('missing APPROVED token'), failRes.stdout);

    assert.equal(git(repo, 'branch', '--show-current'), 'main');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), mainSha);
    assert.equal(git(repo, 'branch', '--list', 'workflow/retire-glossary-alignment'), '');
    assert.equal(git(repo, 'status', '--porcelain'), '');

    const okRes = repo.run(RETIRE_APPLY, [
      'apply',
      'glossary-alignment',
      'into',
      'workflow-core',
      '--subject',
      'refactor: fold glossary-alignment into workflow-core APPROVED',
    ]);
    assert.equal(okRes.status, 0, `expected exit 0, stdout: ${okRes.stdout}\nstderr: ${okRes.stderr}`);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-glossary-alignment');
    assert.equal(
      git(repo, 'log', '-1', '--format=%s'),
      'refactor: fold glossary-alignment into workflow-core APPROVED',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R142-08] resume reports resumed:false on main without branch and switches/resumes when branch exists', () => {
  const repo = setupRetireRepo();
  try {
    const noneRes = repo.run(RETIRE_APPLY, ['resume', 'calc']);
    assert.equal(noneRes.status, 0, `expected exit 0, stderr: ${noneRes.stderr}`);
    assert.equal(JSON.parse(noneRes.stdout).resumed, false);
    assert.equal(git(repo, 'branch', '--show-current'), 'main');

    const applyRes = repo.run(RETIRE_APPLY, ['apply', 'calc']);
    assert.equal(applyRes.status, 0, `expected exit 0, stderr: ${applyRes.stderr}`);

    const onBranchRes = repo.run(RETIRE_APPLY, ['resume', 'calc']);
    assert.equal(onBranchRes.status, 0, `expected exit 0, stderr: ${onBranchRes.stderr}`);
    const onBranchJson = JSON.parse(onBranchRes.stdout);
    assert.deepEqual(onBranchJson, {
      resumed: true,
      branch: 'workflow/retire-calc',
      slug: 'calc',
      targets: [],
      subject: 'refactor: retire calc',
    });

    git(repo, 'switch', 'main');
    const fromMainRes = repo.run(RETIRE_APPLY, ['resume', 'calc']);
    assert.equal(fromMainRes.status, 0, `expected exit 0, stderr: ${fromMainRes.stderr}`);
    assert.ok(fromMainRes.stderr.includes('Switched to Working Branch workflow/retire-calc.'), fromMainRes.stderr);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/retire-calc');
    const fromMainJson = JSON.parse(fromMainRes.stdout);
    assert.deepEqual(fromMainJson, {
      resumed: true,
      branch: 'workflow/retire-calc',
      slug: 'calc',
      targets: [],
      subject: 'refactor: retire calc',
    });
  } finally {
    repo.cleanup();
  }
});

test('[Q-clean-handoff-retire] git status --porcelain is empty after apply or resume success or stop', () => {
  const repo = setupFoldRepo({ preCreateDest: true });
  try {
    const stepStop = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(stepStop.status, 3);
    assert.equal(git(repo, 'status', '--porcelain'), '');

    const unknownStop = repo.run(RETIRE_APPLY, ['apply', 'nonexistent']);
    assert.equal(unknownStop.status, 3);
    assert.equal(git(repo, 'status', '--porcelain'), '');

    const resumeNone = repo.run(RETIRE_APPLY, ['resume', 'glossary-alignment']);
    assert.equal(resumeNone.status, 0);
    assert.equal(git(repo, 'status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }

  const retireRepo = setupRetireRepo();
  try {
    const applyOk = retireRepo.run(RETIRE_APPLY, ['apply', 'calc']);
    assert.equal(applyOk.status, 0);
    assert.equal(git(retireRepo, 'status', '--porcelain'), '');

    git(retireRepo, 'switch', 'main');
    const resumeOk = retireRepo.run(RETIRE_APPLY, ['resume', 'calc']);
    assert.equal(resumeOk.status, 0);
    assert.equal(git(retireRepo, 'status', '--porcelain'), '');
  } finally {
    retireRepo.cleanup();
  }
});
