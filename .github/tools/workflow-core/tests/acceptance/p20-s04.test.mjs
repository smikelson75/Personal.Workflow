import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const RETIRE_APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const CORE_DIR = '.github/tools/workflow-core/tests/acceptance';
const WC_DIR = 'tests/wc';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function planText(slug, oracle, sha, covers, locked) {
  return [
    `# ${slug} plan`,
    '',
    `- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)`,
    '- Next: done',
    `- Oracle: \`${oracle}\``,
    ...(locked ? [`- Tests locked: \`${sha}\``] : []),
    `- Reconciled: \`${sha}\``,
    '',
    '## Phases',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    `| P01 | Init | completed | ${covers} | |`,
    '',
  ].join('\n');
}

function specText(slug, session, reqs) {
  return [
    `# Behavior Spec - ${slug}`,
    '',
    '## Sources',
    `- ${session}`,
    '',
    '## Requirements',
    ...reqs.flatMap(([id, title]) => [`### ${id} - ${title}`, '- Rules:', `  - ${title} holds.`, '']),
  ].join('\n');
}

// Spec-valid fold of glossary-alignment (R31, R32; Oracle tests/ga) into workflow-core,
// and optionally workflow-check (Oracle tests/wc, one tracked file there).
function setupFoldRepo(files, { twoTargets }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nGlossary session.\n');
  repo.write('.workflow/sessions/context-2026-10-01-0900.md', '# Context\n\nCore session.\n');
  repo.write('.workflow/sessions/context-2026-10-02-0900.md', '# Context\n\nCheck session.\n');
  repo.write(
    '.workflow/specs/glossary-alignment-spec.md',
    specText('glossary-alignment', 'context-2026-11-20-1000.md', [
      ['R31', 'Terms are canonical'],
      ['R32', 'Skill files use canonical terms'],
    ]),
  );
  repo.write('.workflow/specs/workflow-core-spec.md', specText('workflow-core', 'context-2026-10-01-0900.md', [['R1', 'Core routing']]));
  if (twoTargets) {
    repo.write('.workflow/specs/workflow-check-spec.md', specText('workflow-check', 'context-2026-10-02-0900.md', [['R2', 'Check output']]));
    repo.write(`${WC_DIR}/existing.test.mjs`, "import { test } from 'node:test';\ntest('[R2-01] ok', () => {});\n");
  }
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.write(`${CORE_DIR}/p01.test.mjs`, "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n");
  repo.commit('chore: init specs');

  const sha = git(repo, 'rev-parse', 'HEAD');
  repo.write('.workflow/plans/glossary-alignment/plan.md', planText('glossary-alignment', 'tests/ga', sha, 'R31, R32', false));
  repo.write('.workflow/plans/workflow-core/plan.md', planText('workflow-core', '.github/tools/workflow-core/tests', sha, 'R1', true));
  if (twoTargets) repo.write('.workflow/plans/workflow-check/plan.md', planText('workflow-check', WC_DIR, sha, 'R2', true));
  repo.commit('chore: init plans');
  return repo;
}

function runSuite(repo, rel) {
  return spawnSync(process.execPath, ['--test', rel], { cwd: repo.dir, encoding: 'utf8' });
}

function findSuite(repo, dir, id) {
  const hit = readdirSync(join(repo.dir, dir)).find(
    (f) => f.endsWith('.test.mjs') && readFileSync(join(repo.dir, dir, f), 'utf8').includes(id),
  );
  assert.ok(hit, `no moved suite holding ${id} in ${dir}`);
  return `${dir}/${hit}`;
}

test('[R142-22] a support file with Move rows to 2 targets is written once per target and each moved suite imports its own copy', () => {
  const repo = setupFoldRepo(
    {
      'tests/ga/a.test.mjs': [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "import { HELP } from './helper.mjs';",
        "test('[R31-01] uses helper', () => { assert.equal(HELP, 'help'); });",
        '',
      ].join('\n'),
      'tests/ga/b.test.mjs': [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "import { HELP } from './helper.mjs';",
        "test('[R32-01] uses helper', () => { assert.equal(HELP, 'help'); });",
        '',
      ].join('\n'),
      'tests/ga/helper.mjs': "export const HELP = 'help';\n",
    },
    { twoTargets: true },
  );
  try {
    assert.equal(runSuite(repo, 'tests/ga/a.test.mjs').status, 0, 'fixture suite a must pass before the move');
    assert.equal(runSuite(repo, 'tests/ga/b.test.mjs').status, 0, 'fixture suite b must pass before the move');

    const res = repo.run(RETIRE_APPLY, [
      'apply',
      'glossary-alignment',
      'into',
      'workflow-core, workflow-check',
      '--override',
      'R32 -> move workflow-check',
    ]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(existsSync(join(repo.dir, `${CORE_DIR}/glossary-alignment-helper.mjs`)), 'core helper copy');
    assert.ok(existsSync(join(repo.dir, `${WC_DIR}/glossary-alignment-helper.mjs`)), 'workflow-check helper copy');
    assert.ok(!existsSync(join(repo.dir, 'tests/ga/helper.mjs')), 'source helper is gone');

    const a = findSuite(repo, CORE_DIR, 'R31-01');
    const b = findSuite(repo, WC_DIR, 'R32-01');
    assert.ok(readFileSync(join(repo.dir, a), 'utf8').includes("'./glossary-alignment-helper.mjs'"));
    assert.ok(readFileSync(join(repo.dir, b), 'utf8').includes("'./glossary-alignment-helper.mjs'"));
    const ra = runSuite(repo, a);
    assert.equal(ra.status, 0, `${ra.stdout}\n${ra.stderr}`);
    const rb = runSuite(repo, b);
    assert.equal(rb.status, 0, `${rb.stdout}\n${rb.stderr}`);
  } finally {
    repo.cleanup();
  }
});

test('[R142-23] a moved file referenced only through another support file keeps a reference to its moved copy', () => {
  const repo = setupFoldRepo(
    {
      'tests/ga/s01.test.mjs': [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "import { A } from './a.mjs';",
        "test('[R32-01] chain', () => { assert.equal(A, 'ab'); });",
        '',
      ].join('\n'),
      'tests/ga/a.mjs': "import { B } from './b.mjs';\nexport const A = 'a' + B;\n",
      'tests/ga/b.mjs': "export const B = 'b';\n",
    },
    { twoTargets: false },
  );
  try {
    assert.equal(runSuite(repo, 'tests/ga/s01.test.mjs').status, 0, 'fixture suite must pass before the move');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const movedA = `${CORE_DIR}/glossary-alignment-a.mjs`;
    assert.ok(existsSync(join(repo.dir, movedA)), 'moved a exists');
    assert.ok(
      readFileSync(join(repo.dir, movedA), 'utf8').includes("'./glossary-alignment-b.mjs'"),
      'moved a imports the moved b',
    );
    const suite = findSuite(repo, CORE_DIR, 'R32-01');
    const r = runSuite(repo, suite);
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  } finally {
    repo.cleanup();
  }
});
