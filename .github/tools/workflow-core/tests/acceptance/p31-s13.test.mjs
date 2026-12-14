import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = '.github/skills/retire-product/scripts/blast-radius.mjs';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function planText(slug, oracle, sha) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P01 | Init | completed | R1 | |',
    '',
  ].join('\n');
}

// One outgoing Product and its resting targets, each with a spec, an Oracle suite, and a done plan.
function setupRepo({ outgoing, outgoingSpec, outgoingFiles, targets }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write(`.workflow/specs/${outgoing}-spec.md`, outgoingSpec);
  for (const [path, text] of Object.entries(outgoingFiles)) repo.write(path, text);
  targets.forEach((t, i) => {
    repo.write(
      `.workflow/specs/${t}-spec.md`,
      `# Behavior Spec - ${t}\n\n## Requirements\n### R${90 + i} - ${t}\n- Rules:\n  - Reads \`.github/skills/${t}/SKILL.md\`.\n`,
    );
    repo.write(`tests/${t}/t.test.mjs`, `test('[R${90 + i}-01] t', () => {});\n`);
  });
  repo.commit('chore: init specs');
  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write(`.workflow/plans/${outgoing}/plan.md`, planText(outgoing, `tests/${outgoing}`, sha));
  for (const t of targets) repo.write(`.workflow/plans/${t}/plan.md`, planText(t, `tests/${t}`, sha));
  repo.commit('chore: init plans');
  return repo;
}

function block(stdout, header) {
  const start = stdout.indexOf(`${header}\n`);
  assert.notEqual(start, -1, `no ${header} in ${JSON.stringify(stdout)}`);
  const end = stdout.indexOf('\n\n', start);
  return stdout.slice(start, end === -1 ? undefined : end).split('\n');
}

function runPlan(repo, args) {
  const res = repo.run(BLAST_RADIUS, args);
  assert.equal(res.status, 0, `args: ${JSON.stringify(args)}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
  return res.stdout;
}

test('[R141-33] row-change answers with missing or extra spaces around -> and move give the same plan as single-spaced ones', () => {
  const suite = 'tests/workflow-core/p01-s01.test.mjs';
  const repo = setupRepo({
    outgoing: 'workflow-core',
    outgoingSpec:
      '# Behavior Spec - workflow-core\n\n## Requirements\n### R31 - Fold rules\n- Rules:\n  - Reads `.github/skills/core/SKILL.md`.\n',
    outgoingFiles: { [suite]: "test('[R31-01] fold', () => {});\n" },
    targets: ['core', 'workflow-check'],
  });
  try {
    const base = ['plan', 'workflow-core', 'into', 'core,', 'workflow-check'];

    const tight = runPlan(repo, [...base, '--override', `${suite}->drop`]);
    const spaced = runPlan(repo, [...base, '--override', `${suite} -> drop`]);
    assert.equal(tight, spaced);
    assert.ok(block(tight, 'Drop:').includes(`- ${suite}`), JSON.stringify(tight));
    assert.ok(!block(tight, 'Move:').some((l) => l.includes(suite)), JSON.stringify(tight));

    const keepLoose = runPlan(repo, [...base, '--override', '  R31 ->  keep  ']);
    const keepPlain = runPlan(repo, [...base, '--override', 'R31 -> keep']);
    assert.equal(keepLoose, keepPlain);
    assert.ok(block(keepLoose, 'Keep:').includes('- R31 - Fold rules'), JSON.stringify(keepLoose));

    const moveLoose = runPlan(repo, [...base, '--override', 'R31 -> move   workflow-check']);
    const movePlain = runPlan(repo, [...base, '--override', 'R31 -> move workflow-check']);
    assert.equal(moveLoose, movePlain);
    assert.ok(
      block(moveLoose, 'Move:').includes('- R31 - Fold rules -> workflow-check'),
      JSON.stringify(moveLoose),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R141-34] requirement headings with missing or extra spaces around - print as normalized R<n> - <title> rows', () => {
  const repo = setupRepo({
    outgoing: 'glossary-alignment',
    outgoingSpec: [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Requirements',
      '### R31-Fold rules  ',
      '- Rules:',
      '  - Reads `.github/skills/workflow-core/SKILL.md`.',
      '### R32   -   Tag lines',
      '- Rules:',
      '  - Writes `.github/skills/workflow-core/scripts/tag.mjs`.',
      '',
    ].join('\n'),
    outgoingFiles: {
      'tests/glossary-alignment/s01.test.mjs': "test('[R31-01] a', () => {});\ntest('[R32-01] b', () => {});\n",
    },
    targets: ['workflow-core'],
  });
  try {
    const out = runPlan(repo, ['plan', 'glossary-alignment', 'into', 'workflow-core']);
    const move = block(out, 'Move:');
    assert.ok(move.includes('- R31 - Fold rules -> workflow-core'), JSON.stringify(out));
    assert.ok(move.includes('- R32 - Tag lines -> workflow-core'), JSON.stringify(out));
  } finally {
    repo.cleanup();
  }
});
