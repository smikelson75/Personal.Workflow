import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST = '.github/skills/retire-product/scripts/blast-radius.mjs';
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

// Spec-valid fold of glossary-alignment (R31, R32; Oracle tests/ga) into workflow-core.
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

const SUITE = [
  "import { test } from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { TOP } from './helper.mjs';",
  "import { NESTED } from './support/helper.mjs';",
  "test('[R31-01] uses both helpers', () => { assert.equal(TOP + NESTED, 'top-nested'); });",
  '',
].join('\n');
const TOP_HELPER = "export const TOP = 'top-';\n";
const NESTED_HELPER = "export const NESTED = 'nested';\n";

function moveDest(stdout, path) {
  const esc = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rows = [...stdout.matchAll(new RegExp(`^- ${esc} -> workflow-core (\\S+)`, 'gm'))];
  assert.equal(rows.length, 1, `expected 1 Move row for ${path}:\n${stdout}`);
  return rows[0][1];
}

test('[R142-24] two moved support files with the same basename get different new paths and apply succeeds', () => {
  const repo = setupFoldRepo(
    {
      'tests/ga/p01-s01.test.mjs': SUITE,
      'tests/ga/helper.mjs': TOP_HELPER,
      'tests/ga/support/helper.mjs': NESTED_HELPER,
    },
    { twoTargets: false },
  );
  try {
    assert.equal(runSuite(repo, 'tests/ga/p01-s01.test.mjs').status, 0, 'fixture suite must pass before the move');

    const plan = repo.run(BLAST, ['plan', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(plan.status, 0, `plan: ${plan.stdout}\n${plan.stderr}`);
    const top = moveDest(plan.stdout, 'tests/ga/helper.mjs');
    const nested = moveDest(plan.stdout, 'tests/ga/support/helper.mjs');
    assert.notEqual(top, nested, 'the 2 support rows must have different new paths');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 0, `apply: ${res.stdout}\n${res.stderr}`);

    assert.ok(existsSync(join(repo.dir, top)), `${top} exists`);
    assert.ok(existsSync(join(repo.dir, nested)), `${nested} exists`);
    assert.equal(readFileSync(join(repo.dir, top), 'utf8'), TOP_HELPER, `${top} keeps its own content`);
    assert.equal(readFileSync(join(repo.dir, nested), 'utf8'), NESTED_HELPER, `${nested} keeps its own content`);

    const suite = moveDest(plan.stdout, 'tests/ga/p01-s01.test.mjs');
    const r = runSuite(repo, suite);
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  } finally {
    repo.cleanup();
  }
});
