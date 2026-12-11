import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = '.github/skills/retire-product/scripts/blast-radius.mjs';
const CORE_DIR = '.github/tools/workflow-core/tests/acceptance';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function planText(slug, oracle, sha, covers, extra = []) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    ...extra,
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| P01 | Init | completed | ${covers} | |`,
    '',
  ].join('\n');
}

// Spec-valid fold of glossary-alignment (Oracle `tests/ga`) into workflow-core and workflow-check
// (Oracle `tests/wc`). R31, R32, R35 govern machine-read files; workflow-core shares the most touchpoints.
function setupFoldRepo(files) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nGlossary session.\n');
  repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nCore session.\n');
  repo.write('.workflow/sessions/context-2026-10-02-0900.md', '# Context\n\nCheck session.\n');
  repo.write(
    '.workflow/specs/glossary-alignment-spec.md',
    [
      '# Behavior Spec - glossary-alignment',
      '',
      '## Sources',
      '- context-2026-11-20-1000.md',
      '',
      '## Requirements',
      '### R31 - Skill files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md`.',
      '',
      '### R32 - Agent files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/work-planner/SKILL.md`.',
      '',
      '### R35 - Reference files use canonical terms',
      '- Rules:',
      '  - Check `.github/skills/pull-work/SKILL.md`.',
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
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/specs/workflow-check-spec.md',
    [
      '# Behavior Spec - workflow-check',
      '',
      '## Sources',
      '- context-2026-10-02-0900.md',
      '',
      '## Requirements',
      '### R2 - Check scripts',
      '- Rules:',
      '  - `.github/tools/workflow-check/check.mjs` validates.',
      '',
    ].join('\n'),
  );
  repo.write(`${CORE_DIR}/p01.test.mjs`, "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n");
  repo.write('tests/wc/p01.test.mjs', "import { test } from 'node:test';\ntest('[R2-01] ok', () => {});\n");
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write(
    '.workflow/plans/glossary-alignment/plan.md',
    planText('glossary-alignment', 'tests/ga', sha, 'R31, R32, R35'),
  );
  repo.write(
    '.workflow/plans/workflow-core/plan.md',
    planText('workflow-core', '.github/tools/workflow-core/tests', sha, 'R1', [`- Tests locked: \`${sha}\``]),
  );
  repo.write('.workflow/plans/workflow-check/plan.md', planText('workflow-check', 'tests/wc', sha, 'R2'));
  repo.commit('chore: init plans');
  return repo;
}

function section(out, header, nextHeaders) {
  const start = out.indexOf(`${header}\n`);
  assert.ok(start >= 0, `missing ${header} in:\n${out}`);
  const body = out.slice(start + header.length + 1);
  let end = body.length;
  for (const next of nextHeaders) {
    const i = body.indexOf(`\n${next}\n`);
    if (i >= 0 && i < end) end = i;
  }
  return body.slice(0, end).split(/\r?\n/).filter(Boolean);
}
const moveRows = (out) => section(out, 'Move:', ['Keep:']);
const dropRows = (out) => section(out, 'Drop:', ['Untested after fold:', 'Unfinished work:', 'Leftover references:']);

const suite = (id, imports = []) =>
  [
    "import { test } from 'node:test';",
    ...imports.map((p) => `import '${p}';`),
    `test('[${id}] holds', () => {});`,
    '',
  ].join('\n');
const HELPER = 'export const helper = 1;\n';
const GA_DEST = `${CORE_DIR}/glossary-alignment-helper.mjs`;

function helperFixture(extra = {}) {
  return {
    'tests/ga/support/helper.mjs': HELPER,
    'tests/ga/p01-s01.test.mjs': suite('R31-01', ['./support/helper.mjs']),
    'tests/ga/p02-s01.test.mjs': suite('R35-01', ['./support/helper.mjs']),
    ...extra,
  };
}

test('[R141-09] a support file follows its Move suite to the target while its Drop suite is dropped', () => {
  const repo = setupFoldRepo(helperFixture());
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'workflow-core', '--override', 'R35 -> drop']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const move = moveRows(res.stdout);
    assert.ok(move.includes(`- tests/ga/support/helper.mjs -> workflow-core ${GA_DEST}`), res.stdout);
    assert.ok(dropRows(res.stdout).includes('- tests/ga/p02-s01.test.mjs'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-10] a support file referenced only by Drop suites is dropped with no Move row', () => {
  const repo = setupFoldRepo(helperFixture({ 'tests/ga/p03-s01.test.mjs': suite('R31-02') }));
  try {
    const res = repo.run(BLAST_RADIUS, [
      'plan', 'glossary-alignment', 'into', 'workflow-core',
      '--override', 'R35 -> drop',
      '--override', 'tests/ga/p01-s01.test.mjs -> drop',
    ]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(!moveRows(res.stdout).some((r) => r.includes('helper.mjs')), res.stdout);
    assert.ok(dropRows(res.stdout).includes('- tests/ga/support/helper.mjs'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R141-11] a support file shared by Move suites going to two targets gets one Move row per target', () => {
  const repo = setupFoldRepo({
    'tests/ga/helper.mjs': HELPER,
    'tests/ga/a.test.mjs': suite('R31-01', ['./helper.mjs']),
    'tests/ga/b.test.mjs': suite('R32-01', ['./helper.mjs']),
  });
  try {
    const res = repo.run(BLAST_RADIUS, [
      'plan', 'glossary-alignment', 'into', 'workflow-core,', 'workflow-check',
      '--override', 'R32 -> move workflow-check',
    ]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const rows = moveRows(res.stdout).filter((r) => r.startsWith('- tests/ga/helper.mjs '));
    assert.deepEqual(
      rows.slice().sort(),
      [
        `- tests/ga/helper.mjs -> workflow-check tests/wc/glossary-alignment-helper.mjs`,
        `- tests/ga/helper.mjs -> workflow-core ${GA_DEST}`,
      ].sort(),
      res.stdout,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R141-12] a support file reached only through another support file moves with the Move suite', () => {
  const repo = setupFoldRepo({
    'tests/ga/b.mjs': HELPER,
    'tests/ga/a.mjs': "import './b.mjs';\nexport const a = 1;\n",
    'tests/ga/p01-s01.test.mjs': suite('R31-01', ['./a.mjs']),
  });
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const move = moveRows(res.stdout);
    for (const name of ['a', 'b']) {
      assert.ok(
        move.some((r) => r.startsWith(`- tests/ga/${name}.mjs -> workflow-core `)),
        `missing Move row for ${name}.mjs in:\n${res.stdout}`,
      );
    }
  } finally {
    repo.cleanup();
  }
});

test('[R141-13] a support file referenced by no suite is dropped with no Move row', () => {
  const repo = setupFoldRepo({
    'tests/ga/unused.mjs': HELPER,
    'tests/ga/p01-s01.test.mjs': suite('R31-01'),
  });
  try {
    const res = repo.run(BLAST_RADIUS, ['plan', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(dropRows(res.stdout).includes('- tests/ga/unused.mjs'), res.stdout);
    assert.ok(!moveRows(res.stdout).some((r) => r.includes('unused.mjs')), res.stdout);
  } finally {
    repo.cleanup();
  }
});
