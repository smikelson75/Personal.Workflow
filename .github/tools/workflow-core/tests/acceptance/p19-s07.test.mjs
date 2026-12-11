import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const RETIRE_APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';
const DEST_DIR = '.github/tools/workflow-core/tests/acceptance';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// A spec-valid fold of glossary-alignment (Oracle `tests/ga`) into workflow-core
// (Oracle `.github/tools/workflow-core/tests`, with an `acceptance/` folder).
// `suites` maps outgoing-Oracle file paths to their text; `extra` adds files outside any Oracle.
function setupFoldRepo(suites, extra = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write('.workflow/sessions/context-2026-11-20-1000.md', '# Context\n\nGlossary session.\n');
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
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  for (const [path, text] of Object.entries(extra)) repo.write(path, text);
  repo.write(`${DEST_DIR}/p01.test.mjs`, "import { test } from 'node:test';\ntest('[R1-01] ok', () => {});\n");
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
      '| P01 | Init | completed | R32 | |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/workflow-core/plan.md',
    [
      '# workflow-core plan',
      '',
      '- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)',
      '- Next: done',
      '- Oracle: `.github/tools/workflow-core/tests`',
      `- Tests locked: \`${sha}\``,
      `- Reconciled: \`${sha}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n'),
  );
  repo.commit('chore: init plans');
  return repo;
}

function runSuite(repo, rel) {
  return spawnSync(process.execPath, ['--test', rel], { cwd: repo.dir, encoding: 'utf8' });
}

function assertRolledBack(repo, mainSha) {
  assert.equal(git(repo, 'branch', '--show-current'), 'main');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), mainSha);
  assert.equal(git(repo, 'branch', '--list', 'workflow/retire-glossary-alignment'), '');
  assert.equal(git(repo, 'status', '--porcelain'), '');
}

function assertStopsOnDropped(suite, dropped) {
  const repo = setupFoldRepo({ 'tests/ga/s01.test.mjs': suite });
  try {
    assert.equal(runSuite(repo, 'tests/ga/s01.test.mjs').status, 0, 'fixture suite must pass before the move');
    const mainSha = git(repo, 'rev-parse', 'HEAD');

    const res = repo.run(RETIRE_APPLY, ['apply', 'glossary-alignment', 'into', 'workflow-core']);
    assert.equal(res.status, 3, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(res.stdout.includes('retire-step-failed (move-suite-paths)'), res.stdout);
    assert.ok(res.stdout.includes('tests/ga/s01.test.mjs'), res.stdout);
    assert.ok(res.stdout.includes('line 2'), res.stdout);
    assert.ok(res.stdout.includes(`${dropped} is dropped`), res.stdout);
    assertRolledBack(repo, mainSha);
    assert.ok(existsSync(join(repo.dir, 'tests/ga/s01.test.mjs')));
    assert.ok(existsSync(join(repo.dir, '.workflow/specs/glossary-alignment-spec.md')));
    assert.ok(existsSync(join(repo.dir, '.workflow/plans/glossary-alignment/plan.md')));
  } finally {
    repo.cleanup();
  }
}

test("[R142-17] a moved suite that references the outgoing spec stops as retire-step-failed (move-suite-paths) and rolls back", () => {
  const suite = [
    "import { test } from 'node:test';",
    "const SPEC = new URL('../../.workflow/specs/glossary-alignment-spec.md', import.meta.url);",
    "test('[R32-01] names the spec', () => { if (!SPEC.pathname.endsWith('.md')) throw new Error('x'); });",
    '',
  ].join('\n');
  assertStopsOnDropped(suite, '.workflow/specs/glossary-alignment-spec.md');
});

test('[R142-18] a moved suite that references the outgoing plan folder stops as retire-step-failed (move-suite-paths) and rolls back', () => {
  const suite = [
    "import { test } from 'node:test';",
    "const PLAN = new URL('../../.workflow/plans/glossary-alignment/', import.meta.url);",
    "test('[R32-01] names the plan folder', () => { if (!PLAN.href.endsWith('/')) throw new Error('x'); });",
    '',
  ].join('\n');
  assertStopsOnDropped(suite, '.workflow/plans/glossary-alignment');
});
