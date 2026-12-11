import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = '.github/skills/retire-product/scripts/blast-radius.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

function setupFoldRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write(
    '.workflow/specs/glossary-alignment-spec.md',
    [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Requirements',
      '### R32 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md` and `.github/skills/pull-work/scripts/route.mjs`.',
      '',
      '### R33 - Guide prose uses canonical terms',
      '- Rules:',
      '  - Check `docs/guide.md` prose.',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/specs/workflow-core-spec.md',
    [
      '# Behavior Spec - workflow-core',
      '',
      '## Requirements',
      '### R1 - Core routing',
      '- Rules:',
      '  - `.github/skills/work-planner/SKILL.md` and `.github/skills/pull-work/scripts/route.mjs` coordinate.',
      '  - Companion spec: `glossary-alignment-spec.md`.',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/specs/other-prod-spec.md',
    [
      '# Behavior Spec - other-prod',
      '',
      '## Requirements',
      '### R50 - Other feature',
      '- Rules:',
      '  - Touches `.github/skills/work-planner/SKILL.md`.',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/specs/sibling-prod-spec.md',
    '# Behavior Spec - sibling-prod\n\n## Requirements\n### R60 - Sibling\n',
  );

  repo.write('tests/ga/s01.test.mjs', "test('[R32-01] a', () => {});\ntest('[R33-01] b', () => {});\n");
  repo.write('.github/tools/workflow-core/tests/acceptance/p01.test.mjs', "test('[R1-01] ok', () => {});\n");
  repo.write('tests/other/p01.test.mjs', "test('[R50-01] ok', () => {});\n");
  repo.write('tests/sibling/s01.test.mjs', "// mentions glossary-alignment\ntest('[R60-01] ok', () => {});\n");

  repo.write('docs/guide.md', '# Guide\n\n<!-- tracked-doc: glossary-alignment, other-prod -->\n');
  repo.write('.workflow/adr/0001.md', '# ADR 1\n\nRefers to glossary-alignment.\n');
  repo.write('.workflow/incubations/idea.md', '# Idea\n\nRefers to glossary-alignment.\n');
  repo.write('docs/research/note.md', '# Note\n\nRefers to glossary-alignment.\n');
  repo.write('.workflow/sessions/s1.md', '# Session\n\nRefers to glossary-alignment.\n');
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
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P15 | Refresh | completed | R1 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/other-prod/plan.md',
    [
      '# other-prod plan',
      '',
      '- Spec: [other-prod-spec.md](../../specs/other-prod-spec.md)',
      '- Next: done',
      '- Oracle: `tests/other`',
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R50 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/sibling-prod/plan.md',
    [
      '# sibling-prod plan',
      '',
      '- Spec: [sibling-prod-spec.md](../../specs/sibling-prod-spec.md)',
      '- Next: done',
      '- Oracle: `tests/sibling`',
      `- Reconciled: \`${sha}\``,
      '',
    ].join('\n'),
  );
  repo.commit('chore: init plans');
  return repo;
}

function setupRetireRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n');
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

test('[R141-01] fold plan sorts Move/Keep/Drop and classifies sweep vs report leftover references', () => {
  const repo = setupFoldRepo();
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'workflow-core,', 'other-prod']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const out = res.stdout;

    const order = [
      'Retire glossary-alignment into workflow-core, other-prod',
      'Working Branch: workflow/retire-glossary-alignment',
      'Move:',
      'Keep:',
      'Drop:',
      'Unfinished work:',
      'Leftover references:',
    ];
    let prev = -1;
    for (const marker of order) {
      const idx = out.indexOf(marker);
      assert.ok(idx > prev, `expected "${marker}" in order in:\n${out}`);
      prev = idx;
    }

    assert.ok(out.includes('- R32 - Skill files use canonical terms -> workflow-core'), out);
    assert.ok(
      out.includes(
        '- tests/ga/s01.test.mjs -> workflow-core .github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs',
      ),
      out,
    );
    assert.ok(out.includes('- docs/guide.md: tag glossary-alignment, other-prod -> workflow-core, other-prod'), out);
    assert.ok(out.includes('- .workflow/specs/glossary-alignment-spec.md'), out);
    assert.match(out, /- \.workflow\/plans\/glossary-alignment\/ \(1 files?\)/);
    assert.ok(out.includes('- R33 - Guide prose uses canonical terms'), out);
    assert.match(out, /Unfinished work:\r?\n- none/);
    assert.match(out, /- \.workflow\/specs\/workflow-core-spec\.md \(\d+\): lines [\d, ]+ - sweep/);
    assert.match(out, /- \.workflow\/adr\/0001\.md \(\d+\): lines [\d, ]+ - report/);
    assert.match(out, /- \.workflow\/incubations\/idea\.md \(\d+\): lines [\d, ]+ - report/);
    assert.match(out, /- docs\/research\/note\.md \(\d+\): lines [\d, ]+ - report/);
    assert.match(out, /- tests\/sibling\/s01\.test\.mjs \(\d+\): lines [\d, ]+ - report/);
    assert.ok(!out.includes('.workflow/sessions/s1.md'), 'sessions must be excluded from leftover references');
  } finally {
    repo.cleanup();
  }
});

test('[R141-02] retire plan with 0 targets drops all R#s, removes empty tag, and keeps shared Oracle locked', () => {
  const repo = setupRetireRepo();
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const out = res.stdout;

    assert.ok(out.includes('Retire calc (no resting target)'), out);
    assert.ok(out.includes('Working Branch: workflow/retire-calc'), out);
    assert.match(out, /Move:\r?\n- none/);
    assert.ok(out.includes('- docs/walkthrough.md: tag calc, workflow-core -> workflow-core'), out);
    assert.ok(out.includes('- docs/only-calc.md: tag removed'), out);
    assert.ok(out.includes('- tests/shared/a.test.mjs: locked by workflow-core'), out);
    assert.ok(out.includes('- .workflow/specs/calc-spec.md'), out);
    assert.match(out, /- \.workflow\/plans\/calc\/ \(1 files?\)/);
    assert.ok(out.includes('- R1 - Calc CLI'), out);
    assert.ok(out.includes('- tests/calc'), out);

    const dropSection = out.slice(out.indexOf('Drop:'), out.indexOf('Unfinished work:'));
    assert.ok(!dropSection.includes('tests/shared/a.test.mjs'), 'shared Oracle path must not be in Drop');
  } finally {
    repo.cleanup();
  }
});

test('[R141-03] Unfinished work lists Next, active Phases, Carry-forward holds, and unlanded branches', () => {
  const repo = setupRetireRepo();
  try {
    const sha = git(repo, 'rev-parse', 'HEAD');
    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# calc plan',
        '',
        '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
        '- Next: plan P06',
        '- Oracle: `tests/calc`',
        `- Reconciled: \`${sha}\``,
        '',
        '## Phases',
        '| # | Phase | Status | Covers | Detail |',
        '|---|-------|--------|--------|--------|',
        '| P05 | Active | in progress | R1 | |',
        '',
        '## Carry-forward',
        '- P05 -> P06: first hold',
        '- P05 -> P06: second hold',
        '',
      ].join('\n'),
    );
    repo.commit('chore: add unfinished work');
    git(repo, 'branch', 'workflow/calc-p05');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const unfinished = res.stdout.slice(res.stdout.indexOf('Unfinished work:'), res.stdout.indexOf('Leftover references:'));
    assert.ok(unfinished.includes('Next: plan P06'), unfinished);
    assert.ok(unfinished.includes('P05'), unfinished);
    assert.ok(unfinished.includes('2'), unfinished);
    assert.ok(unfinished.includes('workflow/calc-p05'), unfinished);
  } finally {
    repo.cleanup();
  }
});

test('[R141-04] --override updates Move/Drop rows and rejects invalid overrides with exit 2', () => {
  const repo = setupFoldRepo();
  try {
    repo.write('tests/ga/s01.test.mjs', "test('[R50-01] a', () => {});\n");
    repo.commit('test: s01 holds an other-prod scenario');
    const res = repo.run(BLAST_RADIUS, [
      'plan',
      'glossary-alignment',
      'into',
      'workflow-core,',
      'other-prod',
      '--override',
      'R32 -> drop',
      '--override',
      'tests/ga/s01.test.mjs -> move other-prod',
    ]);
    assert.equal(res.status, 0, `expected exit 0, stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const out = res.stdout;
    const moveSection = out.slice(out.indexOf('Move:'), out.indexOf('Keep:'));
    const dropSection = out.slice(out.indexOf('Drop:'), out.indexOf('Unfinished work:'));
    assert.ok(!moveSection.includes('R32 -'), 'R32 should be moved out of Move');
    assert.ok(dropSection.includes('- R32 - Skill files use canonical terms'), 'R32 should be in Drop');
    assert.ok(moveSection.includes('- tests/ga/s01.test.mjs -> other-prod '), moveSection);

    const badSyntax = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', '--override', 'bad']);
    assert.equal(badSyntax.status, 2);
    assert.ok(badSyntax.stderr.length > 0);

    const badTarget = repo.run(BLAST_RADIUS, [
      'plan',
      'glossary-alignment',
      'into',
      'workflow-core',
      '--override',
      'R32 -> move nonexistent',
    ]);
    assert.equal(badTarget.status, 2);
  } finally {
    repo.cleanup();
  }
});

test('[R141-05] stops on malformed args (usage), self-target, and unknown-product', () => {
  const repo = setupRetireRepo();
  try {
    const noArgs = repo.run(BLAST_RADIUS, ['plan']);
    assert.equal(noArgs.status, 2);
    assert.ok(noArgs.stderr.includes('Usage: /retire-product <slug> [into <target>[, <target>...]]'), noArgs.stderr);

    const malformed = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into']);
    assert.equal(malformed.status, 2);
    assert.ok(malformed.stderr.includes('Usage: /retire-product <slug> [into <target>[, <target>...]]'), malformed.stderr);

    const selfTarget = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into', 'calc']);
    assert.equal(selfTarget.status, 3);
    assert.ok(selfTarget.stdout.includes('self-target'), selfTarget.stdout);

    const unknownOut = repo.run(BLAST_RADIUS, ['plan', 'no-such']);
    assert.equal(unknownOut.status, 3);
    assert.ok(unknownOut.stdout.includes('unknown-product'), unknownOut.stdout);
    assert.ok(unknownOut.stdout.includes('no-such'), unknownOut.stdout);
    assert.ok(unknownOut.stdout.includes('calc'), unknownOut.stdout);

    const unknownTarget = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into', 'no-such']);
    assert.equal(unknownTarget.status, 3);
    assert.ok(unknownTarget.stdout.includes('unknown-product'), unknownTarget.stdout);
    assert.ok(unknownTarget.stdout.includes('no-such'), unknownTarget.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-06] stops on dirty-tree, not-on-main, detached-head, missing-main, and merge-in-progress', () => {
  const repo = setupRetireRepo();
  try {
    // dirty-tree
    repo.write('notes.txt', 'wip\n');
    const dirty = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(dirty.status, 3);
    assert.ok(dirty.stdout.includes('dirty-tree'), dirty.stdout);
    assert.ok(dirty.stdout.includes('notes.txt'), dirty.stdout);
    assert.ok(!dirty.stdout.includes('Retire calc'), 'must not print plan on dirty-tree');
    git(repo, 'clean', '-fd');

    // not-on-main
    git(repo, 'switch', '-c', 'workflow/other-p01');
    const wrongBranch = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(wrongBranch.status, 3);
    assert.ok(wrongBranch.stdout.includes('not-on-main'), wrongBranch.stdout);
    git(repo, 'switch', 'main');

    // detached-head
    git(repo, 'checkout', '--detach', 'HEAD');
    const detached = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(detached.status, 3);
    assert.ok(detached.stdout.includes('detached-head'), detached.stdout);
    git(repo, 'switch', 'main');

    // merge-in-progress
    git(repo, 'switch', '-c', 'side');
    repo.write('conflict.txt', 'side\n');
    repo.commit('side change');
    git(repo, 'switch', 'main');
    repo.write('conflict.txt', 'main\n');
    repo.commit('main change');
    const mergeRes = spawnSync('git', ['merge', 'side'], { cwd: repo.dir, encoding: 'utf8' });
    assert.notEqual(mergeRes.status, 0, 'expected merge conflict');
    const merging = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(merging.status, 3);
    assert.ok(merging.stdout.includes('merge-in-progress'), merging.stdout);
    git(repo, 'merge', '--abort');

    // missing-main
    git(repo, 'branch', '-m', 'main', 'trunk');
    const noMain = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(noMain.status, 3);
    assert.ok(noMain.stdout.includes('missing-main'), noMain.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-07] stops as target-unreconciled when a target spec changed since Reconciled', () => {
  const repo = setupRetireRepo();
  try {
    repo.write(
      '.workflow/specs/workflow-core-spec.md',
      '# Behavior Spec - workflow-core\n\n## Requirements\n### R10 - Core\n### R11 - Added\n',
    );
    repo.commit('docs: update workflow-core spec');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into', 'workflow-core']);
    assert.equal(res.status, 3);
    assert.ok(res.stdout.includes('target-unreconciled'), res.stdout);
    assert.ok(res.stdout.includes('/work-planner workflow-core'), res.stdout);
    assert.ok(!res.stdout.includes('Retire calc'), 'must not print plan on target-unreconciled');
  } finally {
    repo.cleanup();
  }
});

test('[R143-01] stops as target-mid-phase when a target has an in progress or gating Phase, while allowing active outgoing', () => {
  const repo = setupRetireRepo();
  try {
    const sha = git(repo, 'rev-parse', 'HEAD');
    repo.write(
      '.workflow/plans/workflow-core/plan.md',
      [
        '# workflow-core plan',
        '',
        '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
        '- Next: P13 S01',
        '- Oracle: `tests/shared`',
        `- Reconciled: \`${sha}\``,
        '',
        '## Phases',
        '| # | Phase | Status | Covers | Detail |',
        '|---|-------|--------|--------|--------|',
        '| P13 | Tracked Docs | in progress | R139 | |',
        '',
      ].join('\n'),
    );
    repo.commit('chore: mark target in progress');

    const res = repo.run(BLAST_RADIUS, ['plan', 'calc', 'into', 'workflow-core']);
    assert.equal(res.status, 3);
    assert.ok(res.stdout.includes('target-mid-phase'), res.stdout);
    assert.ok(res.stdout.includes('workflow-core'), res.stdout);
    assert.ok(res.stdout.includes('P13'), res.stdout);
    assert.ok(res.stdout.includes('P13 S01'), res.stdout);
    assert.ok(!res.stdout.includes('Retire calc'), 'must not print plan on target-mid-phase');

    // Outgoing product mid-phase is allowed when retiring with 0 targets.
    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# calc plan',
        '',
        '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
        '- Next: P02 S01',
        '- Oracle: `tests/calc`',
        `- Reconciled: \`${sha}\``,
        '',
        '## Phases',
        '| # | Phase | Status | Covers | Detail |',
        '|---|-------|--------|--------|--------|',
        '| P02 | Active | gating | R1 | |',
        '',
      ].join('\n'),
    );
    repo.commit('chore: mark outgoing gating');

    const okRes = repo.run(BLAST_RADIUS, ['plan', 'calc']);
    assert.equal(okRes.status, 0, `expected exit 0 for active outgoing, stdout: ${okRes.stdout}`);
  } finally {
    repo.cleanup();
  }
});

test('[Q-read-only-blast-radius] plan, override, and failure runs leave status, HEAD, and branches unchanged', () => {
  const repo = setupFoldRepo();
  try {
    const snap = () => ({
      status: git(repo, 'status', '--porcelain'),
      head: git(repo, 'rev-parse', 'HEAD'),
      branches: git(repo, 'branch', '--list'),
    });

    const before = snap();
    const ok = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(ok.status, 0, `expected exit 0, stderr: ${ok.stderr}`);
    assert.deepEqual(snap(), before);

    const ov = repo.run(BLAST_RADIUS, [
      'plan',
      'glossary-alignment',
      'into',
      'workflow-core',
      '--override',
      'R32 -> drop',
    ]);
    assert.equal(ov.status, 0, `expected exit 0, stderr: ${ov.stderr}`);
    assert.deepEqual(snap(), before);

    const fail = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'glossary-alignment']);
    assert.equal(fail.status, 3);
    assert.deepEqual(snap(), before);
  } finally {
    repo.cleanup();
  }
});
